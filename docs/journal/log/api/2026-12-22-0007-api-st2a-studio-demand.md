#### 2026-12-22 00:07 UTC · api · api/st2a-studio-demand · PR none

**Did:** Built Stage 2A's slice 6, part 3 (`docs/plans/stage-2a-studio-ai.md` section 4): `listStudioUnmetSearches`, `getStudioCatalogMeasures`, `reportIntent`'s reason `not_relevant` and the counts behind them (migration 0044; `services/api/src/ai/unmet.ts`, `after-reply.ts`, `eligibility-denials.ts`, `studio-demand.ts`). The privacy harness reads the words the database kept (its check "kept"). Recorded PR #259's merge.

**Why:** ai §17's unmet catalog demand and cat §13.3's measures, for S13 (FQ94, FQ102).

**Verified:** On fresh pgvector databases in the session: the database suite 1,346 of 1,346 and the privacy suite 56 of 56; `services/api`'s unit tests 427; nine planted faults, each caught; the root typecheck, eslint on the changed files, `format:check`, the copy lint, `openapi:check`. After the two suites, one description in the contract changed at the web lane's request (`selection_completed` counts an account once a day, so it's the most it can be); the contracts' tests, 1,619 of 1,619, and `openapi:check` ran after it. Three fresh subagents' reviews (code, privacy, then the reworked version): four must-fix, all fixed; the rest fixed or answered in the plan.

**Not verified:** On `dev`, where guidance stays off and the app has no action for `not_relevant` yet, so S13 shows typed searches first; a branch of this size on GitHub's runners, which its `ci` tells.

**Decisions and questions:** FQ102 (whether a request reported only as not for the shop goes to moderation; default no), agreed with the web and app lanes. A term's words are written only by the third account to search it, which is stricter than FQ94 asks.

**Next:** push; `ci`; the PR, assigned to `beurni2`; the journal-only commit with its number; the founder's card.
