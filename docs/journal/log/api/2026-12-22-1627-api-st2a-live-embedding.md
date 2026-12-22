#### 2026-12-22 16:27 UTC · api · api/st2a-live-embedding · PR none

**Did:** Stage 2A's slice 7c, part 2 (`docs/plans/stage-2a-live.md` section 7): `workersAiEmbedding` in `services/api/src/ai/workers-ai.ts`, Cloudflare Workers AI's adapter for `@cf/google/embeddinggemma-2`; before its cases, `ai.evaluate` embeds each published text on offer its model hasn't read (`services/api/src/ai-evaluation.ts` `unread`, `embedOne`), into `app.catalog_embedding` under that model's name, beside the serving model's vectors; `meantProducts` reads them for the evaluation alone; a limit per model (`ai/embedding.ts` `meaningDistance`); each case's distances and the report's count at each limit; what looks like a contact detail out of every published text embedded (`catalog-index.ts` `embedText`, T68). Records PR #274's merge, PR #272's last runs and `ai-eval`'s first run from `main` (51080431574: it stopped at once, `ai_off`, and its report was published).

**Why:** Gate B's figures need the search by meaning a buyer will have, and `MEANING_DISTANCE` can only be chosen on a real model's distances (ADR-048).

**Verified:** `services/api` (506) unit tests, the evaluation's run (24), the evaluation's cases and the catalog (317) on a database, types and eslint on this branch; the whole database suite (1,386) and the privacy suite (57) with part 3 on top. Two fresh reviews, one on privacy; 45 planted faults, of which 17 weren't caught; those that change what is sent, read, counted or published are caught now, 18 checked again one at a time.

**Not verified:** Nothing was sent to Cloudflare: `ci` and the session never call it. Whether REST wraps this model's answer as it wraps the language model's is open until the first call.

**Decisions and questions:** FQ103's answer is read as covering the entries' other names, which only Studio shows; the PR and its card tell the founder. ADR-063 and ADR-065 each take an update line. The live limit, 0.70, is a first guess.

**Next:** Push; `ci`; the PR; the founder's card; the squash. Then the live run (`docs/plans/stage-2a-live.md` section 6), and part 3, speech.
