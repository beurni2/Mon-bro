#### 2026-12-21 18:22 UTC · api · api/st2a-studio-ai · PR none

**Did:** Planned Stage 2A's slice 6 in three parts (`docs/plans/stage-2a-studio-ai.md`): AI usage, the vocabulary (0043), unmet demand and the catalog's measures (0044). Built part 1, `getStudioAiUsage` (S13's AI overview), from migration 0037's usage rows: `services/api/src/studio-ai.ts` (one query by `GROUPING SETS`), `services/api/src/ai/usage.ts` (`periodBounds`, `figuresOf`, `cacheShareOf`); the studio audience's StudioAiUsage whitelists (`authz/projections.ts`, the scanner's); the privacy matrix's row and the world's three usage rows; the route out of `PLANNED`, whose other slice 6 entries now name parts 2 and 3. The contract's `cache_hits` and `cache_share_basis_points` descriptions corrected (`packages/contracts/src/schemas/ai.ts`, `openapi.json`): an embedding's kept vector is a cache hit too (ADR-063); the shape is unchanged. Also records PR #248's merge, as `api/st2a-offer-guidance` does.

**Why:** The coordinator's order: slice 6 after slice 5. The web lane's S13 is built on the contract and waits for this read.

**Verified:** On fresh pgvector databases: `tests/src/studio/ai-usage.test.ts` 6 of 6; the database suite (`ci_steps.py db-tests`) 1,273 of 1,273 in 90 files; the privacy suite 55 of 55. Planting the median over cache answers, the test adapter in the totals, or the modes unsorted each failed a test, then restored. `services/api`'s unit tests 370 (`ai/usage.test.ts` 9); `packages/contracts` 1,619 and `openapi:check`; root typecheck; eslint on the changed files; copy lint; `format:check`. A fresh subagent's review: 1 must-fix (an embedding's cache hits, which the contract said didn't exist), 1 should-fix (the modes' order untested), 5 nits, no leak; each fixed.

**Not verified:** `ci` on GitHub (next). Nothing on `dev`: the read deploys with the merge.

**Decisions and questions:** `audio_seconds` sums every speech row's audio, a failed transcription's too, as its cost counts it, then rounds down. A period's end is the server's clock cut to the millisecond, as `to` says it. No new FQ or ADR.

**Next:** Push; `ci`; the PR, assigned to `beurni2`; a journal-only commit with its number; once PR #251 merges, `main` merged in; the founder's card; the coordinator's go.
