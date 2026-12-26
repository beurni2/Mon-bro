#### 2026-12-26 22:46 UTC · api · api/st3-words-left-out · PR none

**Did:** `services/api/src/ai/left-out.ts` passes over how a buyer asks to be reached: « riz 25 kg, appelle-moi au 70 12 34 56 » shows its prices without a question. What a product is for still asks: « téléphone pour appeler », « montre qui appelle », « imprimante pour envoyer ».

**Why:** `ci` 52018656969 on `938b983` failed in `tests/src/privacy/matrix-demand.test.ts`. Its buyers search a pack's name followed by « appelle-moi au » and a number, to prove that the number never leaves (T68), then read the pack's price: the search asked to confirm « appelle » and showed no price. The test was right: people write that.

**Verified:** `services/api/src/ai/daily.test.ts` (309), all of `src/ai`, `tests/src/requests/evaluation.test.ts`, and the privacy matrix's file that failed, whole, on Postgres. A fresh reading of the change found that infinitives (« pour appeler », « pour joindre ») tell a phone or a watch: they were taken off, with their tests.

**Not verified:** the rest of the database suites and of the matrix since the change: `ci` on this commit.

**Decisions and questions:** none. « Tel », « WhatsApp » and « contact » stay off the list, since products are told by them: such a sentence costs the buyer a tap.

**Next:** `ci`; the PR; the second day of the short week on `dev`, once the founder has sent the report from the app; then this PR's card.
