# Stage 2A: the AI's answer is a list of quoted facts (`api/st2a-guidance-shape`)

The founder chose on 23 December 2026, on the api thread's card (« Fix, then test all three »): first what the AI is asked, then a test of three models on the same sentences. This is the first part. From `main` at `bdf451334`; no migration, no route, no change of the contract. ADR-069.

## 1. What the first whole run showed

`aev_a3gz2reecqL8ci_b9ukQqA` (`docs/plans/stage-2a-live.md` section 10; `gates/gate-b/ai/2026-12-23-aev_a3gz2reecqL8ci_b9ukQqA/` on `evidence`): of 750 sentences, 40 answers were read, 594 refused twice (the manual form) and 116 calls had no answer in time.

- **The answer was a form, and the model filled it.** Response version 1 had an optional key for everything: category, product, requirements, unknown keys, condition, quantity, budget, clarification, next. The model wrote most of them for most sentences, so it gave a number nobody said 605 times and a budget the server couldn't take 439 times.
- **One bad value lost the whole answer.** The server refused the category it had read right along with the budget it had made up.
- **Long answers.** About 200 tokens a call under the cap of 256 (ai §2.2): 208 were cut in the middle (`not_json`), and 109 didn't come in 8 seconds.

A better model would do better on the same form, but the form itself asks for what the words don't hold. So it changes before the three models are compared.

## 2. The answer (response version 2, prompt version 3; Trouve-moi ça and Mes produits)

```json
{"facts": [
  {"said": "télé", "what": "CATEGORY", "value": "cat_televiseurs"},
  {"said": "43 pouces", "what": "ecran_pouces", "value": 43},
  {"said": "si possible le wifi", "what": "wifi", "how": "wish", "value": true},
  {"said": "150 mille maxi", "what": "BUDGET", "value": 150000}
]}
```

- **`said`:** the user's own words that say it. **`what`:** `CATEGORY`, `PRODUCT`, `CONDITION`, `QUANTITY` or `BUDGET` for a buyer; `CATEGORY`, `BRAND` or `CONDITION` for a shop; or a key of the category's schema. **`how`:** only when it isn't a plain need: `wish`, `not` (they refuse it) or `unknown` (they don't know it, or no category holds it). **`value`.** Twelve facts at most.
- **Nothing to fill:** an empty list is a right answer to « Bonjour ». Nothing says « next », « source » or « clarification »: the server decides these.
- **The shape a model is held to** (`services/api/src/ai/responses.ts` `shapeOf`) is made for each call, from the mode and the attribute keys of that call's context.
- **The instructions** (`ai/prompts.ts`) keep ai §12.1's template and rules, say what a fact is, and show three examples from an invented catalog of umbrellas, which no case of the evaluation is about (a test holds that), so none is given its answer. They are about 1 300 characters longer for a buyer and 1 000 for a shop; the answers, which cost six times as much a token and set the time, are shorter.
- **The private offer keeps its version 1:** its form has five values, and ai §18.1 lists no case for it.

## 3. What the server does with it (`ai/facts.ts`, `ai/validate.ts`)

- **A quote that isn't in the words was said by nobody:** the fact is left out and counted, never held, and costs no repair. The quote's words must all be in the message, in any order, whole: « 1500 » isn't in « 21 500 ». Accents, capitals, signs, spaces and a last « s » or « x » don't count; nor do up to three letters at the end of a word of four or more (« maxi », « maximum ») or one wrong letter in a word of six or more. From there on the server reads the user's own words at that place, never the model's quote, so a model that quotes a whole sentence is read almost as well as one that quotes one word (section 4). A name's words must stand together, with one other among them at most: « double caméra avec carte SIM » isn't « Double SIM ».
- **A number is one of its own quote's and one of the message's,** or the value of a Studio term the words hold. In letters (« deux », « une douzaine »), in figures that may be read another way, or in another unit than the attribute's (« 108 cm » for inches), it waits for the user's tap. A budget in letters is accepted too, and waits like every budget. The server never takes a part of a larger number: « 150 000 » holds no 150, « 1,5 » no 5. A quantity or a budget that repeats an attribute's own number (« 43 pouces ») is left out. « Une télé » says no quantity; « 1 télé » and « une seule » say one.
- **What the words don't carry waits for a tap,** and filters nothing until then (ai §5.2): a yes for « connectée », « noir » for « foncé », a name of which only one word is there; a condition no word says (« à l'occasion », « comme neuf », « remis à neuf », « à usage familial » say none, and « neuf téléphones » or « neuf ans » may be nine); one of two values joined by « ou » when the model gave only one (« 32 ou 43 pouces »); a number that is the most they want (« pas plus de 43 pouces »), since most keys read theirs as the least; and always a product, which the buyer confirms by its picture.
- **« Je ne sais pas » is the user's to say.** A key is marked not known only when the words say so of what's quoted (« je ne connais pas la taille », « la taille, aucune idée »); « un grand frigo, peu importe la couleur » says nothing of the size. When the model marks one it couldn't read (« un grand frigo »), and nothing else read those words, the server asks about that key (`unknown_specification`), so a model can't make a user forget a need.
- **A category is taken as said** when the words name it by its name, by a Studio term, or by catalog entries that are all in it (« Tecno Spark »). Otherwise it waits, and so it does when a word Studio asks about (« portable ») is still open. Entries are found by the words their titles and brands hold, as on `main`, so a shared word can do it too: « sur pied », when every entry that has it is a fan.
- **Refusals are read in the user's words, whatever the model says of them** (`negationOf`), clause by clause; a comma, a bracket or « mais » begins one.
    - **Just before a value they refuse it,** misspelt or not: « sans wifi », « pa de wifi », « sauf le wifi ». « Pas besoin de wifi », « avec ou sans wifi » say they can do without it, so a « no » read there waits for a tap: held at once, it would leave out every television that has it. « Non » there may put a number right (« 32 pouces, non 43 »), so the server asks which.
    - **Elsewhere in the clause, or opening the next one,** they leave the value waiting: « wifi non », « le wifi n'est pas nécessaire », « wifi, mais pas obligé », « je ne sais pas si le wifi… », « pourquoi pas le wifi ».
    - **About something else they do nothing:** another name the context gives (« noir, pas blanc »), a new thing (« wifi, sans antenne »), « pas cher », « pas plus de », « jamais utilisé », or a name that holds the word itself (« Sans fil »).
    - **A category they refuse isn't looked for,** unless they describe it there: « pas de riz brisé », « pas de téléphone d'occasion » refuse only what describes it, and the category waits for a tap.
- **The question is the server's,** from the facts: several categories (`ambiguous_term`; one above another only when words of its own say it, « frigo ou ventilateur »); two values of a key, two conditions, two quantities (`conflicting_values`); a refusal, unless the words also say what is wanted instead, « neuf, pas d'occasion » (`negation`); a category marked `unknown` and none said (`unknown_specification`). Two products choose none, and their category is held when it's the same. Two brands choose none.
- **One bad fact no longer loses the others.** A fact the words hold but the context doesn't (an unknown id or key, a value outside the schema, a number not in its quote) is a problem, sent back once by its code, as before (ai §12.2). What stands of the fuller of the two answers is used, the later when they hold as much; the rest is left out, and the step asks the user what they meant (`unknown_specification`), so nothing said is dropped in silence (ai §5.1). A second answer that says nothing more of a place the first one quoted is asked about the same way, but for a fact about a key the context doesn't have, which leaving out is the right repair of. With nothing that stands, the manual form, as before. **This is where ADR-069 departs from ai §12.2's « then manual fallback »,** and T67 now says so.
- **An answer used in part isn't kept** in `app.ai_cache`, and counts as refused in S13 and in the evaluation. In the evaluation « valid » means wholly valid: nothing refused, and nothing in it that nobody said. S13 counts an answer whose only fault is a fact left out as `ok`, since nothing was asked of the model again.
- **Unchanged:** the merge and what a tap protects, the budget and the quantity always waiting for a tap, the cleaned words, the budget never in a context, the switches, the month's budget, the lease. The contract's answers are the same, field for field.

## 4. The evaluation

- The 750 cases, their labels and the scorer's rules are the same (T58). The report gains one line: how many facts were left out because the words don't hold them.
- **The test's ideal reader now quotes** (`tests/src/requests/evaluation.test.ts` `rightAnswer`): the shortest run of the case's words that says each label, by the server's own reading of words, and the first word when none says it. So it shows what a right answer gets from the server, not that a model will quote as well. It still gets every figure but for the six cases `BEYOND` names, two of them new:
    - `ambiguities-010`, « Je cherche quelque chose pour me rafraîchir. » One word stands for both Réfrigérateurs and Électroménager, which holds it, so the server keeps the narrower; no word names it, so it waits for the buyer's tap. The old answer could say « these two » outright.
    - `ordinary_search-079`, a bag of rice named to its brand: the product waits for the tap, and the search by its wide category lists five others first.
- **Two more readers, in the same test.** One quotes the whole message for every fact: it loses three questions between two categories (« frigo ou ventilateur ») and nothing else. One quotes a number's figures alone: it loses nothing.
- **What waits for a tap, for the ideal reader** (the test holds the counts): the category in 23 of the 650 buyer cases, most for a word Studio hasn't taught yet (« tv », « ventilo »). Of the 579 cases with nothing to clear up, 282 end on « Confirme »: 200 for a budget or a quantity, which wait whatever says them, as before; 53 for a product; 29 for a value, a condition or a category no word names.
- **The first candidate, for an ideal reader: 428 of 538, from 498.** Most of the difference is a product read from words, which filters nothing until the buyer taps it. In 13 cases it's « 2 puces » or « deux SIM » for « Double SIM », which no word says. Studio can teach the phrase (S02).
- **What this doesn't show:** how a real model does with it. Only the run on `dev` will, in the next part.

## 5. Tests first

- `services/api/src/ai/facts.test.ts`: quotes found and not found, words alike and not, clauses, negations, what isn't known, the answer's shape, numbers in figures and in letters.
- `ai/validate.test.ts`, `ai/selection-words.test.ts`: what is held, what waits, what is asked, what is refused, and that no text of the model's comes out.
- `ai/responses.test.ts`: the shape takes what the validation takes and refuses what it refuses, each mode. `ai/prompts.test.ts`: each example read by the server exactly as it's meant, no case given its answer, each code explained.
- `tests/src/requests/guidance-messages.test.ts`, `product-guidance.test.ts`: the messages end to end with scripted answers, a partial answer used and not cached, a category said or waiting. `evaluation.test.ts`: the 750 cases, the three readers, the refused answers and the hostile ones.
- **Each rule is held by a test:** more than 80 of them were taken out one at a time in a copy, and a test failed each time.

## 6. Next: the three models (its own pull request)

The evaluation reads `@cf/ibm-granite/granite-4.0-h-micro`, `@cf/google/gemma-4-26b-a4b-it` and `@cf/mistralai/mistral-small-3.1-24b-instruct` on the same sample, then the best one on all 750. The figures go to the founder side by side. Changing the model is their decision (ai §2.2).
