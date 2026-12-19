#### 2026-12-19 06:32 UTC · api · api/st2a-ai-module · PR none

**Did:** Recorded PR #218's merge (`0d2224b`, 06:04 UTC; `ci` 50452268614 and `web` 50452268552 green). Built Stage 2A's slice 2, part 3 (`docs/plans/stage-2a-sessions.md`), Trouve-moi ça's guidance sessions without a model: migration 0038 (`app.ai_session`, `app.keep_ai_session`, `read_limit`'s `guidance_sessions`); `services/api/src/ai/sessions.ts` (a tap's terms and source, the next step); `services/api/src/intent-guidance.ts` (`createIntentGuidance`, `getIntentGuidance`, `answerIntentGuidance`, `discardIntentGuidance`, and `createIntent`'s `guidance_id` through `lockGuidanceFor` and `completeGuidance`); `decide`'s `guidance.own`; the self projections and the scanner's copy; the privacy world's twelve sessions and the matrix's rows; FQ100. One fresh review (1 must-fix, 8 should-fix, 8 nits), fixed or answered before this commit (section 4's row). At the web lane's ask, `modelName` takes printable ASCII without a space.

**Why:** B05 starts a session when it opens (the app lane's slices 3 and 4); part 4 adds the buyer's words to it.

**Verified:** On the session's Docker Postgres 17.11, fresh: `test:db` 1 174 (`tests/src/requests/guidance.test.ts` 20, among them the two races on real connections and 0038's rules), the privacy matrix 55 of 55; `services/api` 264 (`src/ai/sessions.test.ts` 19); `packages/contracts` 1 610, `openapi.json` up to date; root typecheck; eslint on `services/api/src`, `tests/src` and `packages/contracts/src`; Studio's vitest 1 004; `apps/mobile` `api-shapes.test.ts` 35; the copy lint; `format:check`.

**Not verified:** On `dev`: `ai_request_guidance` stays off there until part 4, so B05 reaches no session; the routes answer 409 AI_UNAVAILABLE at creation. A category of more than 200 published entries would rank only its first 200 by title (none comes near in the pilot's catalog).

**Decisions and questions:** FQ100's default: 20 sessions per account in ten minutes, and a session naming a product takes a `catalog_counts` turn too. A required choice with fewer than two values among its variants offers the schema's choices, and past 20 the manual form. The import cycle between `intents.ts` and `intent-guidance.ts` stays: functions only.

**Next:** Push, `ci`, the PR and the founder's card; then part 4, `api/st2a-ai-messages` (0039).
