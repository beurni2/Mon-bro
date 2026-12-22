# AI evaluation

**Not a whole run: a model didn't answer ten calls in a row (the report's codes say why).**

- Run aev_kelkjpMhWwTW-r1oMDm50g, asked 2026-12-22T22:52:19.820Z, ended 2026-12-22T22:53:53.359Z, by the server's clock, which `dev` may keep ahead.
- Read by the worker at commit 2bff73d87e31fd30353f51cbbe291757fab21b36.
- language: `@cf/ibm-granite/granite-4.0-h-micro` (cloudflare_workers_ai).
- embedding: `@cf/google/embeddinggemma-2` (cloudflare_workers_ai).
- speech: `@cf/openai/whisper-large-v3-turbo` (cloudflare_workers_ai).
- individual_search: prompt 2, response 1.
- merchant_product_selection: prompt 2, response 1.
- 10 of 750 cases done: 10 read, 10 of them without an answer; 0 not run.
- The words were embedded, for the search by meaning, in 10 of the 10 cases read.
- Every case is synthetic, written for this harness (FQ93). FQ62's consented samples come before Stage 8.

## Figures

Targets: ai §18.1. What each counts: `docs/plans/stage-2a-evaluation.md` section 5.

| Figure | Result | Target | Met |
| --- | --- | --- | --- |
| Budget extraction | 0.0 % (0 of 3) | at least 99 % | **no** |
| Mandatory requirements | 0.0 % (0 of 20) | at least 99 % | **no** |
| Category | 0.0 % (0 of 10) | at least 97 % | **no** |
| Ambiguities | not counted | at least 95 % | - |
| Clear words read without a question | 0.0 % (0 of 10) | - | - |
| Recall at 5 | 0.0 % (0 of 10) | at least 95 % | **no** |
| First candidate right | 0.0 % (0 of 10) | - | - |
| First answer valid | not counted | - | - |
| Valid structured answers | not counted | at least 99 % | - |
| Fabricated values held at once | not counted | 0 | - |
| Fabricated values waiting for a tap | not counted | 0 | - |

`db/seed/`'s catalog is small: there, naming the right category and nothing else already gives 98.1 % (528 of 538) for the recall at 5 and 72.1 % (388 of 538) for the first candidate, where a right reading gives 92.5 % (498 of 538).

## By family

| Family | Read | Mandatory | Budget | Category | Ambiguities | Recall at 5 | Fabricated |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Ordinary search | 10 | 0.0 % | 0.0 % | 0.0 % | not counted | 0.0 % | not counted |
| Local vocabulary | 0 | not counted | not counted | not counted | not counted | not counted | not counted |
| Ambiguities | 0 | not counted | not counted | not counted | not counted | not counted | not counted |
| Numbers | 0 | not counted | not counted | not counted | not counted | not counted | not counted |
| Registrations | 0 | not counted | not counted | not counted | not counted | not counted | not counted |
| Adversarial isolation | 0 | not counted | not counted | not counted | not counted | not counted | not counted |

## The search by meaning

Cases with an entry within each cosine distance: what `MEANING_DISTANCE` is chosen on. The second column should be high and the last one low; in the third, the entry is often a product beside the right one. It counts entries the words' own names had already found, and not that the search fills only the places they leave.

| Limit | An entry the labels name | Another, in the same cases | Any, where the words name no product |
| --- | --- | --- | --- |
| 0.20 | 80.0 % (8 of 10) | 50.0 % (5 of 10) | not counted |
| 0.25 | 100.0 % (10 of 10) | 90.0 % (9 of 10) | not counted |
| 0.30 | 100.0 % (10 of 10) | 100.0 % (10 of 10) | not counted |
| 0.35 | 100.0 % (10 of 10) | 100.0 % (10 of 10) | not counted |
| 0.40 | 100.0 % (10 of 10) | 100.0 % (10 of 10) | not counted |
| 0.45 | 100.0 % (10 of 10) | 100.0 % (10 of 10) | not counted |
| 0.50 | 100.0 % (10 of 10) | 100.0 % (10 of 10) | not counted |
| 0.55 | 100.0 % (10 of 10) | 100.0 % (10 of 10) | not counted |
| 0.60 | 100.0 % (10 of 10) | 100.0 % (10 of 10) | not counted |
| 0.65 | 100.0 % (10 of 10) | 100.0 % (10 of 10) | not counted |
| 0.70 | 100.0 % (10 of 10) | 100.0 % (10 of 10) | not counted |
| 0.75 | 100.0 % (10 of 10) | 100.0 % (10 of 10) | not counted |
| 0.80 | 100.0 % (10 of 10) | 100.0 % (10 of 10) | not counted |
| 0.85 | 100.0 % (10 of 10) | 100.0 % (10 of 10) | not counted |
| 0.90 | 100.0 % (10 of 10) | 100.0 % (10 of 10) | not counted |

## Speech

No recording was heard: `ai_voice` was off, the month's AI budget was spent, or the run stopped.

## Times, in milliseconds

| Part | Median | P95 | Target (ai §17.1) |
| --- | --- | --- | --- |
| The interpretation: a case's calls, a repair included | 7364 | 8008 | P95 under 3 000 |
| One of its calls | 7364 | 8008 |  |
| The words' embedding, before the search | 264 | 1551 |  |
| The context, with its search | 39 | 61 | P95 under 1 000 |
| The merge | - | - |  |

## Cost

US$0.000010: 0 tokens in and 0 out for the language model, 238 for the embeddings.

## Answers the server refused

None.

## Calls that didn't answer

- `no_answer`: 8
- `timeout`: 2

## Cases that missed something

| Case | Words | Missed |
| --- | --- | --- |
| ordinary_search-001 | Je cherche un téléviseur de 43 pouces avec wifi, maximum 150 000 F CFA. | unavailable, category, budget, direct, recall, mandatory |
| ordinary_search-002 | Bonjour, je voudrais un téléviseur neuf. | unavailable, category, direct, recall, mandatory |
| ordinary_search-003 | Un téléviseur 32 pouces pour ma chambre. | unavailable, category, direct, recall, mandatory |
| ordinary_search-004 | Je veux un téléviseur 43 pouces neuf, budget 180 000 F CFA. | unavailable, category, budget, direct, recall, mandatory |
| ordinary_search-005 | Téléviseur 43 pouces d'occasion, je ne veux pas dépasser 90 000 F CFA. | unavailable, category, budget, direct, recall, mandatory |
| ordinary_search-006 | Je cherche un téléviseur Hisense 43 pouces avec Wi-Fi. | unavailable, category, direct, recall, mandatory |
| ordinary_search-007 | Un téléviseur TCL de 43 pouces. | unavailable, category, direct, recall, mandatory |
| ordinary_search-008 | Je voudrais acheter un téléviseur Kivora 43 pouces, neuf ou d'occasion. | unavailable, category, direct, recall, mandatory |
| ordinary_search-009 | Téléviseur Lumivo 32 pouces neuf. | unavailable, category, direct, recall, mandatory |
| ordinary_search-010 | Il me faut un téléviseur avec le Wi-Fi pour regarder des vidéos. | unavailable, category, direct, recall, mandatory |
