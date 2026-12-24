# Stage 2A plan: AI guidance and cloud voice for Trouve-moi ça

Written on 18 December 2026 by the api thread, which keeps this index as it keeps `stage-2.md`, once the founder passed Gate A ("gate A passed", in the web thread, 16:29 UTC; the report, `gates/gate-a/gate-a.pdf` on `evidence` at `89474f7`, followed at about 16:45 UTC; `docs/GATES.md` records it). The scope is `docs/MILESTONES.md`, Stage 2A (ADR-050): ai §19.1's step 1, step 3's semantic part, step 4 and step 5's cloud part, for Trouve-moi ça alone, with Studio's AI operations. `docs/plans/ai-catalog-r1.md` section 7 and `stage-2-api.md` section 17 sketched it. Each lane's slices, tests, risks and needs go in its own plan; this index holds what crosses lanes: the plans, the order, the freezes, the evidence, the founder's list and the design handoff.

**Plan first.** No Stage 2A build starts before its lane's plan has merged, and nothing is built on ADR-047, ADR-048 or ADR-049 before the founder answers them (section 5, row 1; `CLAUDE.md`, "Sources of truth"). ADR-050, which adds Stage 2A, is the default of FQ64, which the founder accepted on 11 December 2026.

**Who edits this file:** the api thread. Each lane edits only its own plan; a change here goes through the coordinator.

## 1. The three plans

| Lane | Plan | Scope |
|---|---|---|
| api | `docs/plans/stage-2a-api.md`, next | The contract's AI operations (ai §13); the AI module (ADR-047): sessions and messages with versions and reserved message ids, mode-bound routes, validation and the controlled repair (T67), prompt and schema versions, the cache scoped to the user and the session; one provider adapter per role behind its fake, the live one on `dev` with synthetic data only (FQ59); embeddings with pgvector, indexing jobs and hybrid retrieval after exact, alias and full-text search (ADR-048, ADR-041); usage and cost events, kill switches as feature switches, budget alerts and the cut-off at 100 % (FQ63); cloud transcription with consent, limits and cleanup (T70; FQ60); the merchants' modes, `merchant_product_selection` (Mes produits' search) and `merchant_private_offer` (M06's guidance), each loading a request only through T65's predicate and the branch's projection, never the budget (T8, T68); the evaluation harness with its synthetic cases (FQ62); the leak scanner reading every prompt the fake adapter receives (T68); ai §13.1's error codes, ai §16.2's input and concurrency limits and audit; cat §13.3's measures for S13 |
| app | `docs/plans/stage-2a-app.md` (its sketch: `stage-2-app.md` section 8) | Guided composing in B05 to B07 (processing, clarification, catalog photo choices, review, no match, the manual form; B05 / Corriger l'extraction and Média refusé); voice in Expo Go through cloud transcription with `expo-audio` (permission, consent, recording, processing, the editable transcript, unclear speech, denial, retry, typing instead; ADR-049); Mes produits' text and voice search (`merchant_product_selection`); M06's guidance from the shop's compatible registered products (`merchant_private_offer`, ai §3) |
| web | `docs/plans/stage-2a-web.md` (PR #205; its sketch: `stage-2-web.md` section 8) | S13: AI usage, cost, cache hits, latency and errors by mode, and searches without results, as aggregates only (T68); S14: the model and prompt versions in use, each workflow's kill switch and the budget with its alerts (FQ63); S02: the vocabulary and the index's status |

## 2. The order across lanes

As in Stage 2, the app and web lanes build on the contract's mock first, from the api lane's contract slice, so nothing waits for a route. A flow moves to `dev`, and the founder tries it there, once the api slice that serves it has merged and deployed; the api lane tells the coordinator each time. Every route runs on the fake adapter in `ci` and until the live adapter's slice, so each flow reaches `dev` with the fake's answers first: deterministic, labelled as such in Studio's model line, and enough to try the screens. The api plan sets its own slices; this is their order, for the other lanes to plan by:

| api slice (in order) | On `dev` it serves | App screens that move to `dev` | Web screens that move to `dev` |
|---|---|---|---|
| 1. The contract | (the mock) every Stage 2A operation | All, on the mock | All, on the mock |
| 2. The AI module, on the fake | Trouve-moi ça's guidance session and messages, validation and repair, the scoped cache, usage and cost events, kill switches, the budget and its cut-off | B05 to B07's guided composing, with the manual form beside it | S14's model and prompt versions, kill switches |
| 3. Hybrid retrieval | The catalog's embeddings and indexing jobs, cosine search after the three steps of ADR-041 | Nothing new to draw: B05's search, its matches judged only once the live adapter is in | S02's index status |
| 4. Cloud voice | Uploads of a short recording, transcription, the editable transcript, cleanup | B05's voice states | |
| 5. The merchants' guidance | Mes produits' search by text and voice; M06's guidance from registered products | M07's search, M06's guidance | |
| 6. Studio's AI operations | S13's aggregates (usage, cost, latency, errors, searches without results, cat §13.3's measures), the budget's alerts, the vocabulary | | S13; S14's budgets; S02's vocabulary (approved local terms, kept as the catalog's aliases, ADR-041; phrases that need clarifying) |
| 7a. `ops`' scripts (no freeze) | Two scripts in `tools/ops/`: one stages the Cloudflare secrets into the API's Fly secrets, as `test-codes` stages `DEV_TEST_CODES`; one runs the evaluation harness against `dev`'s live adapter | | |
| 7b. `ops`' jobs (a CI-configuration PR, under a freeze) | Their jobs in `.github/workflows/ops.yml`, with `tools/ci/ops_steps.py`'s entries and tests, as PR #60's script and PR #61's job were split (T58) | | |
| 7c. The live adapter and the evaluation | Cloudflare Workers AI on `dev` for the harness's synthetic cases only (FQ59; FQ93); their scores | Nothing new: the app's own traffic on `dev` stays on the fakes (FQ93) | S13 with the evaluation's usage and cost |

Slices 7a to 7c need the founder's Cloudflare secrets only at 7c (section 5, row 3); they can move earlier the day the secrets are in, but never before slice 2, whose kill switches and budget cut-off every live call goes through (FQ63, T69), nor before the web lane's S14 (its slice 2: the AI switches, the models and the budget, from the contract's mock) is on `dev`, so that Studio can switch inference off before the first live call (the web lane's plan, PR #205).

## 3. Freezes

Each CI-configuration PR (T58) goes up under a freeze the coordinator declares (`docs/MILESTONES.md`, "Lanes"):
- before slice 3, `ci`'s Postgres service gains the `vector` extension: `.github/workflows/ci.yml`'s `postgres:17.11` image has none, so it moves to an image with pgvector for Postgres 17, pinned by digest. Sessions' local databases take the same image. On `dev`, migrations run as `monbro_app`, which can't create an extension: the bootstrap creates it as Supabase's admin, and the Supabase probe lists it (T15). The api plan names the image and the steps;
- slice 7b, the `ops` jobs above;
- no `ci` change for the live provider: `ci` never calls it (ADR-047).

The app and web lanes name theirs in their plans.

## 4. The evidence

Stage 2A has no gate of its own (ADR-050). The founder tries each flow on `dev` as it lands, with the steps each PR gives: on the fake adapter first, then on the live model with synthetic text and synthetic recordings only (FQ59; nobody's real text or voice, the founder's own included, before counsel's review, FQ22). The live adapters serve only the harness's synthetic cases: the app's own traffic on `dev`, typed or recorded, stays on the fake adapters, since a real person's text or voice, the founder's own included, waits for counsel (FQ59; FQ93 asks whether the founder's made-up typed tries may reach the model, its default no). Gate B's report carries Stage 2A's evaluation:
- the harness's scores on its synthetic cases (FQ62: Trouve-moi ça, vocabulary, ambiguity, numbers, registrations and isolation), against ai §18.1's targets, which stay Stage 8's release gate;
- ai §18.2's items for guidance, voice and the provider's failures, by test name: the fourth and seventh, and the first item's guidance part (navigation during inference leaks no answer);
- the privacy matrix and the leak scanner on every AI route, and the scanner's reading of every prompt the fake received: no phone, payment detail, document, competing offer or other person's data, and a budget only in its own buyer's session (T8, T68);
- the tests `stage-2-api.md` section 12 left to Stage 2A: CAT-05's and ai §18.2's third item's vector part (two registrations of one entry, one vector, no reindexing for a registration), CAT-06's (a price, stock or registration change embeds nothing again), CAT-09 and CAT-10's stale vector;
- `docs/TECH-DESIGN.md` section 12's AI latencies (ai §17.1, proposed), measured on the fake and on the live adapter;
- the usage and cost events over the evaluation, beside FQ63's budget.

## 5. What's needed from the founder

In the order the work needs them. Each lane's PR gives the exact steps when its slice gets there.

| # | When | What | Lane |
|---|---|---|---|
| 1 | With the api lane's plan PR | **Answers to ADR-047** (the AI module inside the API, one adapter per role behind a fake, `ci` never calling the provider), **ADR-048** (pgvector in Supabase, 768-dimension vectors, after exact, alias and full-text search) and **ADR-049** (cloud voice from Stage 2A through `expo-audio`, on-device recognition with the store builds), all three proposed since the rulebook PR #84; **FQ93** (above); and the ADR the api plan writes for the worker deleting recordings after transcription (T70; FQ60), since deleting stored objects needs the founder's yes, as ADR-056 had for the branch photos' public copies | api (ADR-049: api and app) |
| 2 | When the app lane's handoff is ready | **The next design handoff** (section 6), pasted into Claude Design, the export attached in the app thread | app |
| 3 | Before slice 7c | **A Cloudflare account and an API token limited to Workers AI** (its "Workers AI - Read" and "Workers AI - Edit" permissions, Cloudflare's REST guide, read on 18 December 2026), as two secrets in GitHub's `dev` environment: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN`. FQ59 and `docs/TECH-DESIGN.md` section 11 put them in Fly's secrets; they get there as the database's do (ADR-035) and `DEV_TEST_CODES` does: `ops` (slice 7a's script, from `main`'s head) stages them into the API's Fly secrets under the same names, and nobody types them anywhere else. The setup thread gives the steps | api |
| 4 | Before slice 7c, only if needed | Workers AI's free allocation is 10 000 neurons a day (Cloudflare's pricing page, read on 18 December 2026); more needs Cloudflare's Workers Paid plan, which is the founder's call. The api lane says in its PR whether the evaluation fits the free allocation. **Done:** the 750 sentences don't fit with the model chosen (ADR-070), and the founder is on that plan already (the api thread, 00:21 UTC on 24 December 2026) | api |
| 5 | As each flow reaches `dev` | **Try it,** with the steps in each PR, on the fake adapters (section 4) | all |

Already decided: FQ59 (Workers AI on `dev`, synthetic data only), FQ60 (voice limits: the spec's), FQ62 (the harness and the synthetic cases now, consented real samples before Stage 8's gate), FQ63 (US$25 a month, alerts at 50, 80 and 100 %, inference off at 100 %); `api.cloudflare.com` and `developers.cloudflare.com` are among the session's allowed hosts. FQ59 asked which EmbeddingGemma Cloudflare lists: on 18 December 2026 its model list has `@cf/google/embeddinggemma-2` (768 dimensions; "zero data retention" by Cloudflare's own label, which counsel hasn't reviewed, FQ22) and `@cf/google/embeddinggemma-300m`, marked deprecated on 20 November 2026. Cloudflare's ids for ai §2.2's other candidates are `@cf/ibm-granite/granite-4.0-h-micro` and `@cf/openai/whisper-large-v3-turbo`. The api plan reads them again when it builds the adapter, and says where the harness's synthetic recordings come from: a text-to-speech model would be a new model, asked as a question first (T63).

## 6. Design

Stage 2A's states without a final frame go in the next handoff (handoff 4), which the app lane writes for all three lanes (`docs/DESIGN-HANDOFF.md`), with ai §19's screen inventory: the buyer's guided composing and the voice states shared with Espace Pro, Mes produits' search and M06's guidance; the web lane lists its S13, S14 and S02 states for it in its plan. Until its frames come back, each lane builds from the spec, the renders and the brand's components and marks each state in `design/reference/INVENTORY.md` (T50).

## 7. What stays outside Stage 2A

- Le Prix du Jour's guidance (Stage 3), on-device recognition (Stage 5), Plans d'offre's and Plans d'achat's guidance (Stages 6 and 7), and the AI release gate with real samples (Stage 8) (ADR-050).
- No AI route publishes, joins, reserves, pays, refunds or moves stock (T67); every Stage 2 flow keeps working without AI, and its manual paths are Stage 2A's fallbacks (T69).
- Studio's quality pages (corrections, policy rejects, regression samples) come with ai §19.1's eighth step, before the pilot (`stage-2-web.md` section 8).
