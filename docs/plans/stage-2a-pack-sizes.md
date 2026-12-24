# Stage 2A: what a pack holds has a name of its own (`api/st2a-pack-sizes`)

Mistral Small 3.1, the founder's choice, read the 750 sentences on `dev` on 24 December 2026 (section 1). This part corrects what it got wrong most. No migration, no route, no change of the contract. ADR-069, amended.

## 1. The 750 sentences

`ai-eval` 51495190406 from `main` at `705ee781f`, every lane's merges held; `aev_0ob6VB7Vw_7yXafcoieRmg`, at `gates/gate-b/ai/2026-12-24-aev_0ob6VB7Vw_7yXafcoieRmg/` on `evidence`. All 750 read, one without an answer (a timeout), for US$0.56.

| Figure | Result | Target | Met |
| --- | --- | --- | --- |
| Budget | 95.8 % (187 of 195) | 99 % | no |
| Mandatory requirements | 96.0 % (605 of 630) | 99 % | no |
| Category | 98.6 % (604 of 612) | 97 % | yes |
| Ambiguities | 88.3 % (167 of 189) | 95 % | no |
| Recall at 5 | 97.9 % (527 of 538) | 95 % | yes |
| Valid answers | 93.7 % (702 of 749) | 99 % | no |
| Made up and held at once; waiting for a tap | 1; 19 | 0; 0 | no |
| The interpretation, P95 | 2.7 s | 3 s | yes |

## 2. What it missed, and why

| What was typed | What came back | Why |
| --- | --- | --- |
| « Je voudrais un sac de riz brisé de 25 kg. », « Un bidon de 5 litres d'huile d'arachide. », « Un téléphone rouge neuf. » | a key its category doesn't have (`key`, refused), and the same after the repair: 34 of the 47 answers never wholly valid | most likely **a key the model made up**, though the shape it was sent lists every key it may use: no schema of the seed has one for a weight, a colour or a fabric. For oils, it may also be the fridge's capacity, which the context held. The answers aren't kept, so the code alone says it. `OTHER` was there for this since version 4, and the model didn't take it |
| « 10 sacs de ciment à 5 500 F CFA l'un. », « Au moins 100 000 F CFA pour un bon réfrigérateur. » | the price as the most they'll pay | nothing said that a price for each, or a least, isn't one |
| « Un téléviseur 32 pouces, pardon, 43 pouces. », « 2 smartphones, enfin non, 3 smartphones. » | the corrected value not held in four such sentences, and a question instead | the rule for two values (« entre 80 et 100 cm », one fact for each) said nothing of a correction |

**What the buyer saw** in the first row: the right category and type, then « describe what you're looking for » again, since something said couldn't be held (ADR-069). A sack of rice of 25 kg is as plain a need as there is here.

## 3. The answer (response version 4, prompt version 5; Trouve-moi ça and Mes produits)

- **`PACK`:** what one sack, can or box of it weighs or holds, when no key of the category's schema is that, with the value null. A name that says what the words are, where `OTHER` only said they were nothing else. Like `OTHER`, the server holds nothing of it, shows nothing and asks nothing; the search reads the words all the same (`services/api/src/ai/facts.ts` `isDetail`).
- **The rules say more exactly** that `what` is nothing but a name in capitals or a key of the category's; that a price for each one when they want several, or a least, isn't a budget; that of a correction only the last counts.
- **One example more for each mode,** of shoe polish: a product no case of the evaluation names. The rules' own quotes are no case's either: `ai/prompts.test.ts` now holds both.

## 4. The server (`services/api/src/ai/validate.ts`)

- **`made_up_key` apart from `key`.** A key none of the context's schemas has, or another category's: the repair tells the model which, and the evaluation's report counts each.
- **A pack's size under a key its category doesn't have asks nothing of the buyer** (`packs`): every figure it quotes is before a weight or a volume (kg, grammes, ml, cl, litres), and the category's schema is in the context with no number key in such a unit. The answer is still refused, repaired once, counted as not valid and never cached; but when that's all that's wrong after the repair, the step is the one the rest of the answer calls for. **Anything else under such a key still asks what was meant:** a count, a budget, a condition, « wifi », « 108 cm ». With nothing else held (« en sac de 25 kg » alone), the manual form comes as before.
- **A fridge's « 200 litres » is never lost as a `PACK`** (`unkeyed`): figures before the very unit one of the category's number keys is in, when no fact gives that key, are refused and repaired, then asked about if they come back as a `PACK` or are left out. In « 200 litres, avec un congélateur de 50 litres », the capacity is given, so the 50 is a detail. An `OTHER` isn't read so, as before, in the first answer or its repair: its model said it's something else (« 8 Go de RAM »).
- **After a repair,** a value the server refused isn't said again by a key made up, any more than by a detail (`dropped`). And what an answer holds is counted without its question (`heldIn`), since one with only a pack's size left out no longer has one: a repair that lost a budget and asks doesn't take its place.
- **What it doesn't catch:** as a `PACK`, a size in letters, a figure with no unit, a decimal (« 1,5 l »), « 500 g » by its letter alone (one letter is read as a unit for litres and watts only) and a unit the server doesn't know (`UNITS`). Under a made-up key, these are asked about.
- **What the new rule makes likelier:** a first answer that gives both « 32 » and « 43 » of « 32, pardon, 43 pouces » beside a stray key, and a repair that rightly keeps the last: the 32 is seen as left out (`dropped`), and the buyer is asked, as before.

## 5. What stays

- The 750 sentences, their labels, the scorer and the targets (T58). An answer with a made-up key is still not valid.
- What is held, what waits for a tap, the cache, the budget never in a context (T8, T67, T68).
- **« Un combiné », « un poste », « un appareil », « un sac de 50 kg »:** 17 of the 22 missed questions are between several categories a word may mean. Studio's vocabulary holds such words as « clarify » terms (ai §5.2), so they're for the founder to add, not for the instructions.

## 6. Tests first

- `ai/validate.test.ts`: a `PACK` holds nothing and asks nothing, unless one of its category's keys takes it, whatever else quotes the same words; not beside the key itself, nor for « l'un », nor between two categories. A pack's size under a stray key asks nothing, unless a key could have taken it or the category's keys aren't known; a count, a budget, a condition, a yes, a bare figure or a length under one is asked about. A repair that gives a refused value a made-up key, or leaves a measure out, is seen; one that calls it an `OTHER` is right. The question isn't counted in what an answer holds.
- `ai/prompts.test.ts`: each kind of fact is told and shown; each example read whole by the server; none about a case's product, and no rule quotes a case.
- `tests/src/requests/guidance-messages.test.ts`: through the route, a pack's size under a made-up key twice leaves the rest held, no question about it and nothing in the cache; a value refused twice still asks; a repair that lost something never takes the place of the first answer.
- `tests/src/requests/evaluation.test.ts`: the 750 cases with the ideal readers, unchanged figures.
- **What no test here can hold:** whether the model follows the sentences. Only a run on `dev` shows it.

## 7. On `dev`

After the merge and its deployment, `ai-eval` from `main` with no input: the 750 again, about US$0.60 and 25 minutes, every lane's merges held. These sentences are the ones the corrections were drawn from, so better figures on them say the corrections work, not how the AI reads words nobody has written yet: FQ62's consented samples, before Stage 8, are for that. The figures go to the founder.

**The second reading** (`ai-eval` 51524221672 from `main` at `f3274db`, 24 December 2026, 06:11 to 06:37 UTC; `aev_udtS6TwlwsPUxWJI7IY9Bw`, at `gates/gate-b/ai/2026-12-24-aev_udtS6TwlwsPUxWJI7IY9Bw/` on `evidence`). All 750 read, two without an answer (timeouts), for US$0.59.

| Figure | First | Second | Target |
| --- | --- | --- | --- |
| Valid answers | 93.7 % (702 of 749) | 98.5 % (737 of 748) | 99 % |
| First answer valid | 92.2 % | 97.3 % | none |
| Clear words read without a question | 90.7 % (509 of 561) | 96.6 % (542 of 561) | none |
| Budget | 95.8 % | 95.8 % (187 of 195) | 99 % |
| Mandatory requirements | 96.0 % | 95.8 % (604 of 630) | 99 % |
| Category | 98.6 % | 98.8 % (605 of 612) | 97 % |
| Ambiguities | 88.3 % | 87.8 % (166 of 189) | 95 % |
| Recall at 5 | 97.9 % | 97.9 % (527 of 538) | 95 % |
| Numbers heard | 79.3 % | 79.3 % (96 of 121) | 98 % |
| Made up and held at once; waiting for a tap | 1; 19 | 2; 11 | 0; 0 |
| The interpretation, P95 | 2.7 s | 1.9 s | 3 s |

- **The keys:** no fact was refused for its key, where 71 were. 39 answers became valid and 3 stopped being: « téléviseurs de la marque Zentral », « smartphones Orbitel » and « réfrigérateur Glacio 200 litres », where the shop names a brand the catalog doesn't have (`brand`), which the repair no longer drops.
- **A price for each, a least:** « 10 sacs de ciment à 5 500 F CFA l'un. » is no longer read as a budget. « Au moins 100 000 F CFA pour un bon réfrigérateur. » and « 5 bidons d'huile d'arachide de 5 litres à 5 000 F CFA. » are still read as the most they'll pay, waiting for a tap.
- **A correction:** « Un téléviseur 32 pouces, pardon, 43 pouces. » and « Du riz brisé, 5 sacs, je corrige, 6 sacs. » are now held as said. « 2 smartphones, enfin non, 3 smartphones. » and « Un smartphone 64 Go, plutôt 128 Go en fait. » still aren't, and « Un réfrigérateur 100 litres, je veux dire 200 litres. » no longer is.
- **Made up and held at once:** a television's 43 inches read in « Le téléviseur TCL TC-43S. », and « 43 pouces de préférence », a wish held as a must, as the first time.
- **What's left is mostly vague words** (« un combiné », « un appareil », « un sac de 50 kg »): section 5 says why they're for Studio's vocabulary.
