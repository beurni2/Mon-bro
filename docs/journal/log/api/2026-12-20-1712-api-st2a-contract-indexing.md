#### 2026-12-20 17:12 UTC · api · api/st2a-contract-indexing · PR none

**Did:** Recorded PR #229's merge (`2ad6e3a`, 16:06 UTC; `ci` 50648021393, `web` 50648021330, `deploy-dev` 50648021311 and `app` 50648021303 green, the probe "all 118 checks passed, beside 1 reading"). Slice 3b's part 1 (`docs/plans/stage-2a-retrieval.md`, new; `docs/plans/stage-2a-api.md`'s update): `db/bootstrap.sql` makes `vector` 0.8.2 in `extensions` and gives `monbro_app` USAGE there, its checks failing the file otherwise (ADR-048, T15). Studio's indexing contract at the web lane's asks: the retry's reason (`StudioIndexingRetry`, its body optional for now through `Operation.bodyOptional`), the five counts, the job's model, `getStudioReindex`, planned for part 2. The probe's reading names an installed `vector`'s schema and owner. FQ101 with its default. A fresh review's findings are fixed or answered (section 4's row).

**Why:** Migration 0040 needs `vector` on `dev` before `deploy-dev` applies it, and only `ops bootstrap` can make it there; the web lane's S02 / Indexation (handoff 4's F23 to F27) needs the contract first.

**Verified:** On fresh Docker servers from `ci`'s image: the DB suite (`ci_steps.py db-tests`, 1193 in 84 files) and the privacy suite (`privacy`, 55); `bootstrap.test.ts`, `ops.test.ts` and `upgrade.test.ts` 27. The contract's tests 1619 and `openapi:check`; `services/api` `app.test.ts` 12; `tools/ops` 298; Studio's vitest 1065; `api-shapes.test.ts` 37; root typecheck, eslint and the copy lint.

**Not verified:** `db/bootstrap.sql`'s `CREATE EXTENSION` running for real as Supabase's `postgres` (on `ci` the admin has made it first, so the line is a notice): `dev`'s `ops bootstrap` after merge is that check. Studio's smoke tests against the new `openapi.json` until `web` runs.

**Decisions and questions:** FQ101 (default: only the guidance sessions find by meaning, not `searchCatalog`). The retry's body stays optional until the web lane sends the reason; part 2 makes it required and merges after. The founder's yes for `dev`'s extension (16:38 UTC) holds for `ops bootstrap` once this merges.

**Next:** Push, `ci`, the PR, the web lane told; the founder's card; then `ops bootstrap` on `dev` with a `dev` claim, and part 2.
