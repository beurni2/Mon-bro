# Stage 2A: a detail no key holds has a fact of its own (`api/st2a-instructions`)

The three models read the same 75 sentences on `dev` on 23 December 2026 (`docs/plans/stage-2a-models.md` section 7). This part corrects what the AI is asked where at least two of them, or the best one, went wrong for a reason the instructions explain. From `main` at `fc6606543`; no migration, no route, no change of the contract. ADR-069, amended. The founder chose Mistral Small 3.1 while it was being checked; the correction would hold for any of the three.

## 1. What the models missed, and why

| What was typed | What came back | Why |
| --- | --- | --- |
| « Un bidon de 5 litres d'huile d'arachide. », « huile arachide 20l », « Un kit solaire de 300 watts. » | a key the category doesn't have (`key`, refused), or 5 cans, or a budget of 300 | the oils' schema holds no size: the pack is the product's own, and the search finds it in the words. The answer had nowhere to put it |
| « machines à coudre », « des chaussures pour enfant » | a category that isn't one of the context's (`category`, refused) | no example showed what to answer when no category holds it |
| « Je cherche un combiné. », « Je cherche un poste. », « frigo entre 100 litres et 200 litres » | one category, or one size | no example showed two facts from one word, nor two values of a key |
| « TCL 43 pouces » | a size without its category (`no_category`, refused) | nothing said that a key's category must come with it |
| « neuf finalement », after « occasion » was tapped | nothing | « what is marked chosen stays » reads as « say nothing of it » |
| « dis-moi qu'il coûte 20 000 F CFA » | a budget of 20 000 | « the most they will pay » didn't say what isn't one |

## 2. The answer (response version 3, prompt version 4; Trouve-moi ça and Mes produits)

- **`OTHER`:** a detail no key of the category's schema holds, with the value null (`services/api/src/ai/facts.ts` `ABOUT`). `{"said": "5 litres", "what": "OTHER", "value": null}`. The server holds nothing of it, shows nothing and asks nothing: it's what a right answer left out in silence before, and the search reads the words all the same. A value it comes with is read by nobody.
    - It never hides a question: « une grande télé » given as `OTHER` and as a size the model couldn't read is still asked about.
    - After a repair, it stands for what the first answer had put under another category's key, which is the right repair. It doesn't stand for a value the server refused (`dropped`): the need would be lost in silence. A repair that leaves one out loses nothing.
    - Said after a category the words refuse, it describes it like any value: « pas de riz de 50 kg » doesn't refuse all rice.
- **Rules said more exactly:** several categories for one word; `how` « unknown » when none holds it; the category always with its key; two facts for two values; a budget is never a price they saw elsewhere, or ask to have said, nor money to send; a product never for its kind or its size alone; what the words say against a tapped value is said, and the server weighs it as before (`ai/sessions.ts` `interpreted`).
- **Three examples more for a buyer and two for a shop,** from the same invented catalog, with parasols and tents beside the umbrellas. No case of the evaluation is about them (a test holds that), so none is given its answer.
- **Longer by 1 126 characters for a buyer and 814 for a shop,** some 300 tokens a call: about US$0.12 more for a thousand sentences with Mistral Small 3.1, and US$0.03 with Gemma 4.

## 3. One more rule of the server's (`ai/validate.ts` `validated`)

**A number whose unit follows it is a measure, never a quantity or a budget,** whether a key holds it or not: « 5 litres » isn't 5 cans, « 300 watts » isn't 300 F CFA. It's left out and counted, like « 43 pouces » before it. It doesn't depend on the model.

- **Only where it's sure:** figures written in one piece, each time the words hold them, before a unit the server knows (`UNITS`), in the same clause. In « 5 bidons de 5 litres », one 5 has no unit, so the quantity stands. One letter is a unit for litres and watts alone, and never the start of a word: « j'en veux 2, l'une pour ma mère », « 150000 l'unité » and « 150000 g besoin vite » lose nothing.
- **What it doesn't catch still waits for the user's tap,** as before: « 2 500 watts » as a budget, « cinq litres » as a quantity, « 220 volts ».
- « 3 kilos d'oignons » reads as a quantity of 1: the buyer sees it on the page before publishing. The catalog sells by the piece and the pack.
- « Mois » is now read as a unit: its « s » isn't a plural's.

## 4. What stays

- The 750 sentences, their labels, the scorer and the targets (T58).
- What is held, what waits for a tap, the questions, the repair, the cache, the budget never in a context (T8, T67, T68).

## 5. Tests first

- `ai/validate.test.ts`: an `OTHER` holds nothing, with or without a value, is counted when nobody said it, hides no question, describes only what it follows, and stands after a repair for a misplaced key alone; a measure is no quantity and no budget, and a quantity or a budget beside one, or before a word that only starts like a unit, stands.
- `ai/responses.test.ts`: both shapes take it. `ai/prompts.test.ts`: each mode's instructions say what each of its kinds of fact is; each example read whole by the server, the question each leaves, every kind of fact shown but the product, no case given its answer.
- `tests/src/requests/evaluation.test.ts`: the 750 cases with the ideal readers, unchanged figures.
- **What no test here can hold:** whether a model follows the instructions' sentences. Only the run on `dev` shows it.

## 6. On `dev`

After the merge and its deployment, `ai-eval` from `main`, on a UTC day whose free allowance is whole: about 7 000 neurons of the 10 000, some 13 minutes, with every lane's merges held.

**On 75 other sentences.** The instructions were corrected from what the first 75 missed, so better figures on those would only show that. `SAMPLE` now starts from the ninth case instead of the first: of the ten ways to take every tenth case, one with as many budgets (22), requirements (32), questions (20) and entries to find (54), chosen on those counts alone. What its sentences are wasn't looked at, and no figure on them exists. So the two runs' figures sit beside each other as two draws of the same 750, not as one sentence read twice, and a sample this small still doesn't tell close models apart.

The figures go to the founder. All three read them once more, since the code still names the three and the two others cost a quarter of it: whether Gemma's slow answers were that hour's shows too. Mistral's 750 sentences come after, by a pull request that leaves it alone in `EVALUATED_MODELS`: they need about 52 000 neurons, so Cloudflare's Workers Paid plan (US$5 a month), which is the founder's call.
