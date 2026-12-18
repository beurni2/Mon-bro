#### 2026-12-18 22:08 UTC · api · api/st2a-contract · PR none

**Did:** Recorded PR #208's merge (`ed9fd55`, 21:12 UTC; `ci` 50389502221 and `deploy-dev` 50389502218 green on it) and marked ADR-047, ADR-048, ADR-049 and ADR-060 approved and FQ93, FQ97 and FQ98 decided, as its card did. Built Stage 2A's slice 1, the contract (`docs/plans/stage-2a-contract.md`): 35 operations in `packages/contracts/src/operations/ai.ts` with `schemas/ai.ts` and `fixtures/ai.ts`, planned in `services/api/src/routes.ts` for slices 2, 4, 5 and 6: the buyer's guided session (the only one with a budget), Mes produits' and M06's sessions, voice consent, recordings and transcripts, and Studio's models, spending, usage, unmet searches, measures, vocabulary and indexing jobs; five errors; optional `StudioOverview.ai_spending`, `StudioCatalogEntry.index_status` and `IntentCreate.guidance_id`. One fresh review (2 must-fix, 10 should-fix, 5 could), fixed or answered (`docs/journal/api.md` section 4's row).

**Why:** The app lane's slice 3 and the web lane's slices 2 to 6 build on the contract and its mock (`docs/plans/stage-2a.md` section 2).

**Verified:** In the session: `packages/contracts` 1 608 tests and `openapi:check`; `services/api` 240 (the planned-versus-built check included); Studio's vitest 970 and the site's 58; root `pnpm run typecheck` and `pnpm run lint`; `apps/mobile` `tests/api-shapes.test.ts` 33; the copy lint.

**Not verified:** `ci` on this commit; nothing runs on `dev` (no route is built).

**Decisions and questions:** The AI switches (four `FeatureKey`s, a `platform` scope) and `AI_LOCKED` wait for a later contract PR: Studio's typed switch words fail the root typecheck on a new key, so the web lane adds the strings first (`web/st2a-ai-switch-words`, agreed through the coordinator). A vocabulary term's author is `saved_by`, a field Studio's `call()` already takes down to a name. Unmet searches readable by Studio's support too, by FQ94's default.

**Next:** `ci`, the PR and the founder's card; then tell the coordinator the contract and mock are on `main`.
