#### 2026-12-26 22:25 UTC · api · api/st3-words-left-out · PR none

**Did:** Le Prix du Jour's search in words, corrected after the test of 25 December:
- `services/api/src/ai/left-out.ts` finds the words of the product that no value holds (« olive » of « huile d'olive », « sans fil », a size the model forgot). When a followed pack or a category is called by all of them, they're its name; otherwise the search asks, and shows no pack before the buyer's tap. Several sizes of a pack of which any will do (« riz de 5 à 10 kg »), and another product here after « et » (« du riz et de l'huile »), ask nothing.
- `services/api/src/ai/validate.ts` gives values without a category the one category that takes them all, and knows a brand or a grade however it's spelled.
- `services/api/src/catalog-search.ts` keeps « maïs », which the database's French dictionary dropped as « mais »: « huile de maïs » found every oil.
- `docs/plans/stage-3-price-evaluation.md` section 7 says what changed and which words are still passed over.
- The evaluation's report says what a right reading and a name alone reach now (`services/api/src/ai/eval/report.ts` `BY_ITSELF`): 67 and 50 of 68, from 68 and 68.
- Records PR #437's merge, the founder's yes to the short week on `dev`, and its first day, played there.

**Why:** « huile d'olive 5 litres » showed other oils' prices (ai §8.1, T67: the server checks what the model answers).

**Verified:** in the session, on `main` at `769a490`: unit tests of `services/api`, `packages/domain`, `tools/ops`, Studio's own and the contract's; the database suites of the catalog, the guidance, the evaluation and the daily prices; types, lint, format and copy. The 75 sentences, each with its detail taken out of the answer: every one that has a detail asks, or finds it. A right reading of the 75 still finds 67 of the 68 packs without a tap; « polo en coton taille M » asks, since no value holds a size of clothes. The whole database runs in `ci` on this commit.

**Not verified:** the live model hasn't read the 75 again: that needs this on `dev`.

**Decisions and questions:** none. Some of `daily.test.ts`'s expectations changed on purpose: two names that nothing joins, a sentence about a price, and « riz pas parfumé » now ask.

**Next:** `ci`; the short week on `dev`; then this branch's PR and its card.
