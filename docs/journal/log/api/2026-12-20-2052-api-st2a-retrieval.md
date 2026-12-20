#### 2026-12-20 20:52 UTC · api · api/st2a-retrieval · PR none

**Did:** Recorded PR #231's merge (`df5cef4`) and `dev`'s `vector` 0.8.2 (`ops` runs 50665175415 and 50665406690). Built slice 3b's part 2 (`docs/plans/stage-2a-retrieval.md` sections 3 to 5): migration 0040 (catalog embeddings keyed by entry, model and the folded text's hash; indexing jobs; the reindex row, `fake` serving; the first indexing; `app.queue_catalog_index` from 0016's triggers), `services/api/src/ai/embedding.ts`, `catalog-index.ts` (the worker's `catalog.embed` and `catalog.reindex`), `studio-indexing.ts` (four operations) and `index_status`; the contract's retry reason, `running`, `stale` and `model` required; ADR-062 (proposed) and T24; the probe's `vector` check; bootstrap's sign-in asked again on a refused password. A fresh review's findings fixed: the P95 in `float8`, the upkeep `SKIP LOCKED` behind search-row locks, a failed write's call charged, float4's range, the hash of folded words, and the tests it asked for.

**Why:** ai §6.3, §17 and cat §11.2 need every current version indexed by meaning before part 3 reads the vectors in guidance sessions; Studio's S02 / Indexation (F23 to F27) needs the jobs, the retry and the reindex.

**Verified:** On a fresh pgvector database: `tests/src/catalog/indexing.test.ts` 18 of 18 (twice); the database suite 1,213 of 1,213; the privacy suite 55 of 55; unit tests (api 304, contracts 1,619, Studio 1,143, ops 302, domain 265); root typecheck and lint; copy lint; `format:check`; guards 1 and 3.

**Not verified:** 0040 and the probe's new check on `dev`, until `deploy-dev` runs after the merge; Studio's smoke tests of the retry, until the web lane's PR #234 is on `main`.

**Decisions and questions:** ADR-062 waits for the founder with this PR. FQ101 stands on its default.

**Next:** Push; `ci`; open the PR; once PR #234 merges, merge `main` in, `ci` and `web` green, the founder's card, the coordinator's go.
