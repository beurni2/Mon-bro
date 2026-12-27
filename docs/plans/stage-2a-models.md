# Stage 2A: three language models on the same sentences (`api/st2a-models`)

The second part of the founder's choice of 23 December 2026 (« Fix, then test all three », the api thread's card, 03:17 UTC): once the AI's answer is a list of quoted facts (`docs/plans/stage-2a-guidance-shape.md`, ADR-069), three models read the same sentences on `dev`, and the founder picks on the figures. ai §2.2 asks for one model a role after its evaluation. No migration, no route, no change of the contract or of a workflow. The app keeps the test adapters (FQ93).

## 1. The candidates (`services/api/src/ai/models.ts` `LANGUAGE_CANDIDATES`; `EVALUATED_MODELS` until section 8)

All three are on Workers AI, the provider the founder approved for synthetic text on `dev` (FQ59, FQ93). Prices and parameters: each model's own page and input schema, read on 23 December 2026.

| Model | US$ a million tokens, in / out | Held to the answer's shape by | Its longest answer |
| --- | --- | --- | --- |
| `@cf/ibm-granite/granite-4.0-h-micro` (ai §2.2's) | 0.017 / 0.112 | `response_format`, the schema itself | `max_tokens` |
| `@cf/google/gemma-4-26b-a4b-it` | 0.10 / 0.30 | `response_format`, the schema named, as OpenAI's | `max_completion_tokens`; its thinking turned off by `chat_template_kwargs` |
| `@cf/mistralai/mistral-small-3.1-24b-instruct` | 0.351 / 0.555 | `guided_json` | `max_tokens` |

`workers-ai.ts` `HOLDS` writes each one's way, and a model without one makes no adapter. Everything else is the same for the three: the instructions, the context, temperature 0, 256 tokens at most, eight seconds a call (four since 27 December 2026, a message's first silent call made once more) and one repair. A repair's problems now go at the end of the instructions, not in a second message of the user's: some models' templates refuse two in a row, and nothing said Gemma's and Mistral's here don't. JSON Mode's own page lists none of the three, so a refusal is possible (`docs/LIMITATIONS.md`, 23 December): it shows in the report as Cloudflare's status and number, and the server's validation depends on none of it (T67).

**One thing the three share changes with them:** the search by meaning keeps entries within 0.33 of the words, no longer 0.70, which kept them all (`docs/plans/stage-2a-live.md` section 7). It's set before the comparison because it changes the products, and their categories' attributes, that each model reads beside the words.

## 2. A run for each (`services/api/src/ai-evaluation.ts` `runsOf`)

- **One candidate alone** is what a run was: the 750 cases, then the recordings while `ai_voice` is on.
- **Several** give one run each, on the same `SAMPLE`, without the recordings, which no language model reads, and whose figures the run of 23 December has.
- The worker knows its runs by their fingerprints, which hold the models, prompts and cases, and reads the one asked. It stops one it doesn't know (`other_version`), as before. A run, its cases' rows, the month's budget and the switches are unchanged.

## 3. The sample (`ai/eval/cases.ts` `SAMPLE`)

Every tenth case: 75, a tenth of each family, with 20 budgets, 18 ambiguities, and 54 sentences with an entry to find. It tells a model that works from one that doesn't, not 97 % from 99 %: the one chosen then reads all 750 before the app ever uses it, by a pull request that leaves it alone in `EVALUATED_MODELS`.

**Why not more:** Workers AI gives 10 000 neurons a day for nothing, and more needs Cloudflare's Workers Paid plan, US$5 a month, which is the founder's call (`docs/plans/stage-2a.md` section 5, row 4). A call's instructions and context hold 4 730 characters on average, some 1 820 tokens at the 2.6 characters a token of the run of 23 December. One call a sentence, the answers some 80 tokens, is 84 neurons for the three models together, 62 of them Mistral's: about 6 300 for the 75. With every answer repaired at its longest it would be 15 000. So it fits unless more than about half the answers need a repair. Mistral reads last: if the day's allowance ends, only its run stops, and the report says so (`http_429_…`, a refusal's code). If it ends within its last nine sentences the run isn't stopped, since ten in a row stop one, and the report's first lines count those sentences.

## 4. The report (`ai/eval/report.ts` `comparisonOf`, `tools/ops/src/ai-eval.ts`)

- `ai-eval` asks for a run, waits for its end, then asks for the next one's, an hour at most for all of them. A sentence took Granite 12.6 seconds in the middle case on 23 December (P95 15.3), nearly always with a repair: at that pace the 225 would take 47 to 57 minutes, so the hour can end before the third run does.
- `ai-eval --run <the first run's id>` then goes on from there: it keeps the runs read whole, waits for the one running, its job made again if it died, asks again for those that stopped or were never asked, and writes the whole comparison. So a day's allowance that ends in the third run costs that run alone, another day. The error names the id. Without `--run`, `ai-eval` begins again and stops the run going on, unless it's the first one, which it joins; the workflow's own words for its input don't say so, and change with the next pull request that touches it (T58). Another candidate's id reports that run alone.
- The first run gives the comparison its id, so it's kept whatever its end: when it stopped for what would stop them all, only a new comparison is of use.
- A model that never answers (`no_answer`) doesn't keep the next from its turn; any other stop (the switches, the budget, a deploy, no key, a failing worker) would stop them all, so it asks no more.
- `report.md` begins with the figures side by side, in bold those that miss their target, with the time (P95) and the price of a thousand answered sentences; then each run's own report, as `docs/plans/stage-2a-evaluation.md` section 8 describes it.
- **A run cut short can't pass for a bad model, nor a silent model for a fast one.** Above the figures, a line says each thing that would make a column misleading: which run stopped, how many of the 75 it read and why; how many sentences a model left without an answer, by code, each counted as a miss; those `dev`'s catalog doesn't hold; which model wasn't asked; and runs read by two versions of the server. None of a stopped run's figures is called a miss, beside the others or in its own report. A model that never answered has no figure, time or price, and a call refused at once isn't timed.
- `scores.json` is the first run's, as the publishing job reads it (`tools/ci/ai_eval_steps.py`), with the others `beside` it.

## 5. Tests first

- `ai/workers-ai.test.ts`: what each candidate is sent, to the letter; the same shape to the three in every mode; no adapter without a way; the prices.
- `ai/eval/report.test.ts`: the columns, the bold, what is said first (a run cut short, sentences without an answer or not run, a model not asked, two versions of the server), a model that never answered, each run's own report a level down.
- `ai/eval/cases.test.ts`: a tenth of each family, and enough of what each figure counts. `ai/eval/spoken.test.ts`: the recordings are heard by a model alone.
- `tests/src/requests/evaluation-run.test.ts`: `ops ai-eval` through three runs, the same words in the same order to each, the second never answering, the third read whole; no other run asked once one stops for what would stop them all; the hour shared by the runs, and the comparison taken up again by its first run's id, its lost job made again and an earlier comparison's runs left out; the one that stopped asked again, and the others not; the same comparison written again without another run.

## 6. On `dev`

1. This merges after `api/st2a-guidance-shape`; `deploy-dev` replaces the worker.
2. The coordinator pauses every lane's merges: a deploy would stop the run.
3. `ai-eval` from `main`, with the four switches on (S14), and never on 23 December: the whole run of that UTC day used some 5 500 of its 10 000 neurons. Two hours of pause hold the hour, and `--run` if it ends too soon. If Mistral's run ends for want of the day's allowance, `--run` the next day reads it alone.
4. The report on `evidence`, and the founder's card with the three columns, what each would cost at 10 000 buyers, and a recommendation.

## 7. The run of 23 December 2026

`ai-eval` 51382869824 from `main` at `fc6606543`, 16:32 to 16:46 UTC; `aev_XfncxNS18lZ-yOGrdY2dMQ` and the two beside it, at `gates/gate-b/ai/2026-12-23-aev_XfncxNS18lZ-yOGrdY2dMQ/` on `evidence`. The founder had written in the api thread at 16:01 UTC: « You do not have to wait at 7pm for the test », so it didn't wait for the next day. The three runs were read whole.

| Figure | Target | Granite 4.0 h-micro | Gemma 4 26B | Mistral Small 3.1 24B |
| --- | --- | --- | --- | --- |
| Sentences answered in time | all | 74 of 75 | 72 of 75 | 75 of 75 |
| Budget | 99 % | 15 of 20 | 16 of 20 | 19 of 20 |
| Mandatory requirements | 99 % | 41 of 57 | 52 of 57 | 56 of 57 |
| Category | 97 % | 53 of 62 | 58 of 62 | 60 of 62 |
| Ambiguities | 95 % | 9 of 18 | 15 of 18 | 13 of 18 |
| Recall at 5 | 95 % | 46 of 54 | 50 of 54 | 53 of 54 |
| Valid answers | 99 % | 58 of 74 | 64 of 72 | 68 of 75 |
| Made up and held at once; waiting for a tap | 0; 0 | 1; 25 | 0; 3 | 0; 9 |
| The interpretation, P95 | 3 s | 6.7 s | 7.2 s | 2.2 s |
| A thousand sentences | - | US$0.039 | US$0.190 | US$0.647 |
| A month, 10 000 buyers who send 30 messages each | - | US$12 | US$57 | US$194 |

- **No model meets every target.** Mistral meets the recall and the time, and Gemma and Mistral hold nothing made up without a tap.
- **Of the sentences it answered, Gemma read about as many right as Mistral:** 16 of 18 budgets, 52 of 53 requirements, 58 of 60 categories. Its three timeouts are misses, and the reason its slowest answers pass 7 seconds; whether they were that hour's, one run can't tell.
- **Granite is out:** five budgets of 20 and 16 requirements of 57 missed, and 25 values nobody said.
- **By our own count the day's two runs used about 11 400 neurons,** past the 10 000 a UTC day gives for nothing, and Cloudflare refused no call (`docs/LIMITATIONS.md`). At its price, what is past them is some US$0.02, if the account is on a paid plan.
- **The founder chose Mistral Small 3.1** at 17:51 UTC, on the card of 17:06 UTC, which recommended it. What the sentences missed showed is corrected in `docs/plans/stage-2a-other-details.md`.

## 8. The one chosen, alone (`api/st2a-mistral`, ADR-070)

- **`EVALUATED_MODELS` holds Mistral Small 3.1 24B alone,** so a run reads all 750 sentences and, while `ai_voice` is on, the recordings (section 2). The three stay in `LANGUAGE_CANDIDATES`, each with its price and its way of holding the answer's shape (`workers-ai.ts` `HOLDS`): to compare again, put several back in `EVALUATED_MODELS`.
- **Nothing changes for the app or Studio:** they call the test adapters (`ACTIVE_MODELS`; FQ93).
- **The 750 in one run:** some 30 minutes at the pace of 24 December, the recordings besides, with every lane's merges held, and some 49 000 neurons, so past the 10 000 a day that are free: some US$0.43 on Cloudflare's Workers Paid plan (US$5 a month), which the founder already has (the api thread, 00:21 UTC on 24 December 2026). A run of one model that stops part-way begins again from the first sentence, and `--run` refuses the ids of the comparisons before it, whose candidates are others.
- **Tests first:** the chosen model is the only one evaluated, it's one of the candidates, and the recordings are heard beside it (`ai/workers-ai.test.ts`, `ai/eval/spoken.test.ts`); the report and the comparison of several still hold, on the three candidates (`ai/eval/report.test.ts`, `tests/src/requests/evaluation-run.test.ts`).
