#### 2026-12-24 04:34 UTC · api · api/st2a-pack-sizes · PR none

**Did:** Corrected what the AI is asked and how the server reads its answer, from Mistral's reading of the 750 sentences (`docs/plans/stage-2a-pack-sizes.md`): a fact kind `PACK` for what one sack, can or box weighs or holds, rules for a price for each, a least and a correction, one example more for each mode (`services/api/src/ai/prompts.ts`, `facts.ts`; response version 4, prompt version 5); and in `validate.ts`, a key made up told apart from another category's, nothing asked of a pack's size under such a key, a fridge's « 200 litres » never lost as a `PACK`, and the fuller of two answers chosen without counting its question. ADR-069's update, T67's edit, a row in `docs/LIMITATIONS.md`. Recorded PR #328's merge.

**Why:** 34 of Mistral's 47 answers never wholly valid gave « 25 kg » of rice, « 5 litres » of oil or a colour a key the category doesn't have, and the buyer was asked to describe their need again. The founder was told it would be corrected first, then read again.

**Verified:** `services/api/src/ai` 333 tests; on a database, the 750 cases with the ideal readers, one whole run of the evaluation, both searches' and the offer's guidance, voice, and Studio's AI pages; the whole typecheck, ESLint on what changed and formatting. Two fresh reviews; every finding fixed or answered.

**Not verified:** Whether the model follows the new instructions: only the 750 sentences on `dev`, after the merge, show it. `main`'s runs on `4eadecc` were still going.

**Decisions and questions:** ADR-069's update and T67's edit, for the founder to approve with this PR. No new question. For later: words that may mean several categories (« combiné », « poste », « appareil ») for Studio's vocabulary.

**Next:** `ci`, the PR, the founder's card, the squash; then the 750 sentences again on the coordinator's merge pause.
