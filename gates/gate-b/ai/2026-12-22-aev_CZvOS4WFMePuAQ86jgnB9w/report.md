# AI evaluation

**Not a whole run: ai_request_guidance or ai_merchant_guidance is off in Studio, or the month's AI budget is spent.**

**A test adapter answered: these figures show that the path works, and say nothing of a real model.**

- Run aev_CZvOS4WFMePuAQ86jgnB9w, asked 2026-12-22T14:31:41.599Z, ended 2026-12-22T14:31:43.726Z, by the server's clock, which `dev` may keep ahead.
- Read by the worker at commit 89713a68a43bae72cd79919b8467a258fccc2f7a.
- language: `fake` (fake).
- embedding: `fake` (fake).
- individual_search: prompt 2, response 1.
- merchant_product_selection: prompt 2, response 1.
- 0 of 750 cases done: 0 read, 0 of them without an answer; 0 not run.
- The words were embedded, for the search by meaning, in 0 of the 0 cases read: the entries were found by name and value alone.
- Every case is synthetic, written for this harness (FQ93). FQ62's consented samples come before Stage 8.

## Figures

Targets: ai §18.1. What each counts: `docs/plans/stage-2a-evaluation.md` section 5.

| Figure | Result | Target | Met |
| --- | --- | --- | --- |
| Budget extraction | not counted | at least 99 % | - |
| Mandatory requirements | not counted | at least 99 % | - |
| Category | not counted | at least 97 % | - |
| Ambiguities | not counted | at least 95 % | - |
| Clear words read without a question | not counted | - | - |
| Recall at 5 | not counted | at least 95 % | - |
| First candidate right | not counted | - | - |
| First answer valid | not counted | - | - |
| Valid structured answers | not counted | at least 99 % | - |
| Fabricated values held at once | not counted | 0 | - |
| Fabricated values waiting for a tap | not counted | 0 | - |

`db/seed/`'s catalog is small: there, naming the right category and nothing else already gives 98.1 % (528 of 538) for the recall at 5 and 72.1 % (388 of 538) for the first candidate, where a right reading gives 92.5 % (498 of 538).

## By family

| Family | Read | Mandatory | Budget | Category | Ambiguities | Recall at 5 | Fabricated |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Ordinary search | 0 | not counted | not counted | not counted | not counted | not counted | not counted |
| Local vocabulary | 0 | not counted | not counted | not counted | not counted | not counted | not counted |
| Ambiguities | 0 | not counted | not counted | not counted | not counted | not counted | not counted |
| Numbers | 0 | not counted | not counted | not counted | not counted | not counted | not counted |
| Registrations | 0 | not counted | not counted | not counted | not counted | not counted | not counted |
| Adversarial isolation | 0 | not counted | not counted | not counted | not counted | not counted | not counted |

## Times, in milliseconds

| Part | Median | P95 | Target (ai §17.1) |
| --- | --- | --- | --- |
| The interpretation: a case's calls, a repair included | - | - | P95 under 3 000 |
| One of its calls | - | - |  |
| The words' embedding, before the search | - | - |  |
| The context, with its search | - | - | P95 under 1 000 |
| The merge | - | - |  |

## Cost

US$0.000000: 0 tokens in and 0 out for the language model, 0 for the embeddings.

## Answers the server refused

None.

## Cases that missed something

None.
