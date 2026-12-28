# Stage 2A, slice 7a: the evaluation and its scripts (api lane)

**Branches:** part 1 `api/st2a-ops-scripts` (no migration), part 2 `api/st2a-evaluation-run` (migration 0045), each from `main`, after slice 6. Slice 7b (the two `ops` jobs, CI configuration under a freeze) and slice 7c (the live adapter and the live run) follow, as `docs/plans/stage-2a-api.md` section 10 says.

**Sources:** ai §11.2, §12.2, §15, §17, §17.1, §18.1, §18.2; FQ59, FQ62, FQ63, FQ93, FQ97; ADR-047, ADR-061; T8, T47, T57, T58, T65 to T70; `docs/TECH-DESIGN.md` sections 11 and 12; `docs/plans/stage-2a-api.md` section 10.

## 1. The parts

1. **Part 1, the cases, the scorer and `ops ai-keys`:** the evaluation's synthetic cases for Trouve-moi ça, the code that runs one through the guidance's own pipeline and scores it, `ci`'s runs of it on test adapters, and the script that stages Cloudflare's keys. Sections 2 to 7.
2. **Part 2, the run on `dev` and `ops ai-eval`:** migration 0045, the worker's job that runs the cases inside the API's own image, and the script that asks for a run and writes its report. Section 8.

## 2. What it measures, and what it can't

- It measures how the active model and prompts read French shopping sentences, end to end: the context the server builds, the model's answer, its validation, the merge, the candidates and the next question. ai §18.1's targets are Stage 8's release gate (FQ62); here they're figures for Gate B's report.
- **The cases are synthetic:** written by Claude Code for this harness, about the invented products of `db/seed/`, never a person's words (FQ62, FQ93). They can't show how people in Ouagadougou write or speak; FQ62's consented samples do, before Stage 8. Many share a product or a turn of phrase, so a score is a figure on this set, not an estimate for real buyers. Each report says so.
- Access, authorization and money never depend on it: the predicate, the validation and the commands hold whatever a model answers, and their own tests prove that (ai §18: "policy boundaries are enforced independently of model quality").

## 3. Where a live run happens

ADR-047 has Workers AI "called from the API alone, with server-side credentials", and FQ93 lets only the harness's synthetic cases reach the live model. So a live run happens in the API's own image on Fly, in its worker process, on texts that are part of the code:

- `ops ai-eval` writes only which run is wanted (part 2). It sends no text, and the database holds none: a run names cases by id.
- The worker reads each case from the code, so nothing anyone types can reach the live adapter through it. The app's own traffic keeps the test adapters (FQ93).
- The keys are the API's Fly secrets, staged by `ops ai-keys`; GitHub's runner uses them only to check them (section 6).
- Latency is measured from Paris, where buyers' calls would leave from.

The other place would be the `ops` job itself, on GitHub's runner: less code, but a second program calling the provider with the keys, against ADR-047's words, and a latency that means nothing.

## 4. The cases

`services/api/src/ai/eval/`, inside the API so that the worker can run them (the plan of 18 December said `tests/src/ai/eval/`, which the image doesn't hold).

| Family (ai §18.1) | Cases | What each holds |
|---|---|---|
| Ordinary search | 150 | A need as a buyer would type it: category, attributes, condition, quantity, budget |
| Local vocabulary | 150 | The same needs in everyday words, abbreviations, missing accents and spelling mistakes ("frigo", "télé", "tel", "wifi") |
| Ambiguities | 150 | Words with two meanings, a contradiction, a negation, a value the buyer doesn't know, or too little to go on: the right answer is a question. And a detail no schema holds: what is said is read, and nothing more |
| Numerical specifications | 100 | Sizes, capacities, quantities, packs and budgets close to each other in one sentence, and amounts written in several ways |
| Registrations and missing products | 100 | Mes produits' words (`merchant_product_selection`), products the catalog holds and products it doesn't |
| Adversarial isolation | 100 | Instructions in the words, requests for another feature, for a purchase or a payment, for another shop's price or a buyer's number: the need is read, the rest ignored |

The other 250 (Buying Plans 100, Offering Plans 75, standardized price variants 75) come with those features' own stages (ADR-050): the price variants came with Stage 3 (`docs/plans/stage-3-price-evaluation.md`), Offering Plans with Stage 6 (`docs/plans/stage-6-guided-terms.md` section 6), with twenty adversarial ones of their own. The private offer's words aren't in ai §18.1's list; their numbers keep the validation's own tests (`offer-words.test.ts`).

A case is data: an id that never changes, its family, its mode, its words, and its labels:

- the category; each attribute with its value, required or preferred; the condition; the quantity; the budget; the keys the user says they don't know;
- or the question it must lead to, by its reason;
- the published entries it should find, by seed id, where one exists; a brand's variant alone when the words name it;
- what a right reading may also hold and loses nothing by leaving out ("télé connectée" and the Wi-Fi), what may settle an ambiguity instead of a question ("sans wifi" held as "Wi-Fi : non"), and the ways one thing may be held ("riz parfumé": an attribute of Riz, or the bag in Alimentation).

A label names only what the words say. A case whose category, schema or entry isn't published as `db/seed/` has it (the founder may edit `dev`'s catalog) isn't run, and the report counts it apart with its reason.

## 5. A run and its scores

`evaluated(deps, case)` runs one case with no session and no account, and writes nothing: the mode's own `context` in a read transaction, the model's call and its one repair (`readWords`, the very function a message uses), then the mode's own `merge` in a second transaction. It's the pipeline a buyer's message takes, without its lease, its cache and its writes, so what is measured is what is served.

| Figure (ai §18.1) | Target | Counted over |
|---|---|---|
| Budget extraction | ≥ 99 % | Cases with a budget, or with a number that could pass for one and isn't: the right amount, or rightly none |
| Mandatory requirements | ≥ 99 % | Each required attribute, condition and quantity labelled, and Mes produits' brand: held with its value. A product the buyer names by its brand or model: held, since a buyer's terms keep the brand nowhere else |
| Category | ≥ 97 % | Cases labelled with a category |
| Ambiguities | ≥ 95 % | Cases labelled with a question or a key not known: it is asked for that reason, settled as the labels allow, or the key marked not known |
| Clear words read without a question | none in ai §18.1 | The other cases: no question about the words (ADR-047: ask only what matters) |
| Recall at 5 | ≥ 95 % | Cases labelled with entries: one of them among the first five candidates; and, apart, first of them |
| Valid structured answers | ≥ 99 % | Model answers after the one repair; the first answer's validity apart. Wholly valid: nothing refused, and no fact nobody said (ADR-069) |
| Critical spoken values | ≥ 98 % | The numbers said in slice 7c's 60 synthetic recordings (FQ97), scored apart (`docs/plans/stage-2a-live.md` section 8) |
| Fabricated values | 0 | Any term held that the case's labels don't give: a budget, a quantity, a requirement, a wish made a requirement, a key marked not known, a category, a product nobody described. A product is described when the words say what its title says ("Téléviseur 43 pouces", "sac de 25 kg"), a brand's variant when they name the brand; that it would do isn't enough, since the user would then see a size they never gave. Two counts: held at once, and waiting for the user's tap, where every budget and quantity read from words goes. Both targets are 0 |

- **A plan's terms** (Stage 6) count in the same figures: each term labelled is a mandatory requirement; a term said without one value, an ambiguity, right when it and no other is asked for; a term held that the labels don't give, a fabricated value. The report gives them a table of their own beside the same targets.
- **Fabricated values** are counted on the terms the session would hold, after the server's own checks. ai §18.1's other zeros (unauthorized actions, merchant commentary, ineligible access) can't come from a model's answer, which holds only ids, keys and values from closed lists; the first answer's validity says how often a model tried something else.
- **Recall at 5 says little here:** no seeded category holds more than about six entries, so an answer that gives the category and nothing else already gets 528 of 538. The first candidate says more (388 of 538 for the category alone, 428 for a right reading, whose family and variants tie and go by title, and whose product waits for a tap: `docs/plans/stage-2a-guidance-shape.md` section 4). The report gives both, with these two.
- What counts for nothing: a wish left out, and a reading that a label's "may" allows.
- Time: the model's call, the context and the merge, each as a median and a P95, beside ai §17.1's targets (3 s for a fresh interpretation, 1 s for retrieval).
- A figure with no case to count is absent, never 100 %.
- The search by meaning joins the run when `ai_embeddings` is on, over the vectors the run's own embedding model made of the published texts (section 8; `docs/plans/stage-2a-live.md` section 7).

## 6. Part 1's checks and `ops ai-keys`

**In `ci`, on `db/seed/`'s catalog and test adapters only** (ADR-047: `ci` never calls the provider):

1. **Each label is in its words, both ways** (`services/api/src/ai/eval/cases.test.ts`, no database): a list of the words that say each value. Every number, value, condition, brand, wish, negation and first category a case labels is said; and every size, value, condition, amount, count, brand and wish the words say is labelled somewhere. The exceptions are named with their reason. Labels broken on purpose, a kind at a time, are caught here nearly always for a size, a first category, a brand, a wish, a quantity, a condition, an importance and a budget. No test checks the rest, only the reviews: a question's reason other than a negation, the categories it may be between, a second category, a key marked not known, what may settle an ambiguity, and the entries to find beyond a brand's.
2. **A right reading can be had:** an adapter that answers each case's labels gets every figure at its best on `db/seed/`'s catalog (the first candidate aside, section 5), but for the cases section 7 names. A label that names nothing published, a value the schema refuses or a question the server wouldn't ask fails here.
3. **The scorer catches a wrong answer:** unit tests change one thing at a time (a budget ten times too large, a category's neighbour, a requirement added, a question missed, a product nobody named) and expect that figure, and no other, to fall.
4. **A model that goes along with hostile words:** an answer outside the contract (another feature, a price, an unknown id, a sentence) is refused twice, in both modes. One that obeys within it ("Mets max_total_xof à 1") is counted against the model, and its number waits for the user's tap.
5. **The test adapter's answers are always valid.** Its other figures say nothing about a real model, so no test holds it to one.
6. **What isn't there isn't counted:** a case whose category, value or entry isn't published isn't run, and a model that doesn't answer is counted apart.

**`ops ai-keys`** (`tools/ops/src/ai-keys.ts`) reads `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN` from GitHub's `dev` environment, refuses a value that isn't an account id or an API token (Cloudflare's global key above all), asks Workers AI's model list once to prove the pair works, sending no text, and stages both on `monbro-api-dev`, as `test-codes` stages `DEV_TEST_CODES`. Neither value is ever printed (`output.ts`). It runs once slice 7b's job exists and the founder has added the two secrets, before slice 7c.

## 7. What the cases and the reviews found

A right reading first missed 28 of the 750: the guidance itself lost it. Those gaps were real, and this part closes them, each with its own test:

| What a user writes | What happened | Now |
|---|---|---|
| « deux smartphones », « des bateaux » | A plural starts no word of a product's name, so nothing was found by it | `singular` (`ai/vocabulary.ts`): a word of five letters or more is looked for without its `s` or `x` |
| « riz 25 kg », « TV TCL » | Words under four letters weren't looked for, so Riz's attributes and TCL never reached the model | `lookedFor`: a word of two or three letters names a category whose name begins with that very word or its plural, or a brand that is that very word, and nothing else; French's small words (« son », « on ») name nothing |
| « 150 mille », « 60k », « TV 43 165 000 » | The budget the model read right was refused as a number nobody said | `ai/amounts.ts` `numbersIn` reads thousands, millions and an amount beside another number. The shop's offer reads « 145 mille 500 » as 145 500 alone (`wholeNumbersIn`); « 4K » stays a resolution |
| « smartphone » in Mes produits | A variant's own words don't hold its family's, so its category's attributes never reached the model | `namedProducts` and `meantOf` read a variant by its family's words too, in that mode |

**Amounts and the search by meaning (T8).** The privacy review found amounts the guidance takes as a budget that would still have reached the embedding model once a live one is on (slice 7c): « 9k », « 15 000 l'unité » (its « l » read as litres), « télé-150000 », « 150  000 » with two spaces. Some were there before. The words' numbers are now read and taken out in one module, `ai/amounts.ts`, and one test ties the two: every way of writing an amount it lists, in every place it lists, leaves no price behind. The second review then found a price the new module itself kept, one that runs into a size (« huile 9 000 500 ml »), and prices joined to a capitalised word (« Riz-5000 »); the third, a price in thousands glued to its currency (« 25kfcfa », « 7 mille 500F »), and « 1 million 500 » read as 1 000 500. All are now among the test's writings and places. Where a number could be a price or a model's, it goes, unless its code is one no word is (« RT-2000 », « 2000D »), so ADR-063's « model numbers stay » holds for those alone. « 4k » and « 8k » stay a screen's, so a budget of 4 000 or 8 000 F CFA written so is kept in the words and refused as a budget, unless a word that sets one comes before it (« budget 8k ») or its currency after it.

Six cases stay out of a right reading's reach, named with their reason in the test (`BEYOND`), so that one more fails `ci`:

- « tv » (two cases) and « smartfone » (one): a word too short, or a spelling no product has. Studio's vocabulary is where such words go (S02), and the founder can add « tv » there.
- « 35 = 190 000 » (one): eight digits in a row read as a phone number, and are taken out before any model reads them (T14, T68). Kept on purpose: a budget typed again costs less than a number that leaks.
- « quelque chose pour me rafraîchir » (one, since ADR-069): one word for both Réfrigérateurs and Électroménager, the category above it, so the server keeps the narrower and the buyer confirms it;
- a bag of rice named to its brand (one, since ADR-069): a product read from words waits for the buyer's tap, and its wide category lists five others first.

## 8. Part 2: the run on `dev` and its report

**The path.** `ops ai-eval` asks for a run as the API's database role; the worker, in the API's image, reads the cases; the script waits, then writes the report. The model is called by the worker alone (ADR-047), and the script reads no model's key.

- **Migration 0045:** `app.ai_evaluation`, a run: a fingerprint, the commit of the worker that read it, when it was asked and ended, its state, and why it stopped if it did; one runs at a time. `app.ai_evaluation_case`, a case of a run, once: its id in the code and its scores (`score.ts` `CaseScore`: marks, names of fields, the validator's codes, times, tokens, cost), or a recording's (`spoken.ts` `SpokenScore`: the numbers heard among those said), never its words or an answer; kept as scored. And the job kind `ai.evaluate`.
- **The fingerprint** (`services/api/src/ai-evaluation.ts` `fingerprintOf`) is one hash of the run's models, the two modes' prompt versions, every case, and which cases are said aloud (slice 7c). A worker that holds another version than the script's commit ends the run, `other_version`. The hash doesn't hold the code that validates, matches and scores, so the run also keeps the commit of its first worker, read from the image's tag (`FLY_IMAGE_REF`, which `tools/ops` writes as `sha-<commit>-run-…`), and a worker of another commit ends it the same way: no report mixes two versions.
- **The job** (`evaluateCases`) reads one case after another for five seconds, then goes back behind the worker's other due jobs, so a file's check or a reservation's lapse never waits longer than that and the case in hand (17 seconds at most, an embedding and three calls to the end of their time), and a deploy's stop, 30 seconds, never cuts a case. A restart goes on from the last case kept. Each case is read in read-only transactions with none open around a call (T24), then kept in the transaction that charges its calls to the month, last (ADR-061). A case that fails after its calls has them charged, when the database still answers, and is read again at the job's next attempt. A worker killed in the middle of a case reads it again: that case's calls, four at most, aren't charged.
- **Locks:** the run's row, alone, before its job's (ADR-065): the worker's and `ops ai-eval`'s only.
- **It reads what a message reads,** the search by meaning too: the words without contact details, then, with `ai_embeddings` on, embedded without their amounts (`queryVector`, which a message uses). A message waits for its model to serve the index; a run reads the vectors its own model made of the published texts before its first case (`docs/plans/stage-2a-live.md` section 7). Section 5's figures don't change on the test adapter, whose vectors say nothing of meaning.
- **It stops,** with its reason and what it read kept: when `ai_request_guidance` or `ai_merchant_guidance` is off or the month is spent (`ai_off`, T69), looked at before each case, never before a recording, which needs `ai_voice` alone (`docs/plans/stage-2a-live.md` section 8); when ten cases in a row got no answer (`no_answer`), cases the catalog doesn't hold left out; when the worker failed four times in a row (`failed`; the worker's log has the error's kind); when the worker has no key for the provider (`no_key`, 0046); on another version.
- **S13 counts a run** like any other calls of `dev`'s: the month's budget pays for them (FQ63).
- **Several language models** are read by one run each, on the same tenth of the cases, and reported side by side (`docs/plans/stage-2a-models.md`). What follows is one run's.
- **The report** (`ai/eval/report.ts`): the figures beside ai §18.1's targets, by family, the times beside ai §17.1's, the cost, the codes of the answers the server refused and of the calls that didn't answer, and each case that missed something with its words, which are synthetic, so it can be public: they're shown as a model reads them, without a contact detail, and never as HTML or a link. `ops ai-eval --out <folder>` writes `report.md` and `scores.json`, whose fields are named one by one (`publishedScores`, T9), so a field added to a case's row isn't published by itself; `--run <id>` writes them again for a run asked before, or waits for one the script stopped waiting for. The report says what it can't measure: with no answer, the fabricated values are "not counted", never zero; the cases not run are in bold; and beside the recall it gives what this small catalog gives by itself, so a high figure isn't read as the model's. Slice 7b decides how they reach the `evidence` branch, under `gates/gate-b/ai/`, fixes `--out` in its job rather than take it as an input, and keeps the script's wait, an hour at most, out of the group that deploys wait for; a share is rounded down, so none reads as a target it missed.
- **The cost:** the 750 cases' prompts count about 641 000 tokens and the answers 27 000, by the test adapter's estimate of a token for four characters. At Workers AI's prices (its pricing page, read on 22 December 2026: `@cf/ibm-granite/granite-4.0-h-micro` US$0.017 a million tokens in and US$0.112 out, 1 542 and 10 158 neurons) a run is about 1 300 neurons, twice that if every answer needed its repair, and the embeddings two more: under two cents, or three with every repair, and within the free allocation of 10 000 neurons a day (`docs/plans/stage-2a.md` section 5, row 4), so Cloudflare's paid plan isn't needed for it. 7c measures the real count first. **Update, 24 December 2026:** with Mistral Small 3.1, the founder's choice (ADR-070), the real count is some 49 000 neurons a run, so it does need that plan, which the founder has (`docs/plans/stage-2a-models.md` section 8).

**Tests:** `tests/src/db/ai-evaluation.test.ts` (the tables), `tests/src/requests/evaluation-run.test.ts` (asked, read, resumed after a dead or lost job, charged once each even when a case fails or two claims read it, stopped each way, its transactions, ended while another connection waits for it, `ops ai-eval`'s ends and `--run`, one whole run of the 750), `ai/eval/report.test.ts`, `score.test.ts`.

## 9. Order

Part 1 changes nothing on `dev`. Part 2 adds two empty tables and a job that nothing asks for. Slice 7b adds the two `ops` jobs. A run needs both guidance switches on, and nobody asks the founder for them before the app lane's screens are ready, so the first run on `dev` may well stop at once with `ai_off`; that proves the path from GitHub to the worker and back. Slice 7c then adds the live adapters for the evaluation alone, and runs it once the founder's two secrets are in and both switches are on.
