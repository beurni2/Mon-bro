# Stage 2A, api slice 7c: the live models, for the evaluation alone (`api/st2a-live`)

`docs/plans/stage-2a-api.md` section 10's slice 7c. ADR-047 (one adapter per role inside the API, `ci` never calling the provider), FQ59 (Cloudflare Workers AI on `dev`, synthetic text and recordings only) and FQ93 (only the evaluation's synthetic cases reach a live model; the app's own traffic stays on the test adapters) decide what this slice may do. From `main`, after slice 7b.

## 1. The parts

1. **Part 1, the language model** (this plan's sections 2 to 6): the adapter for `@cf/ibm-granite/granite-4.0-h-micro`, read by the worker's `ai.evaluate` alone.
2. **Part 2, the search by meaning:** the adapter for `@cf/google/embeddinggemma-2`, an index of its vectors for the evaluation alone, and `MEANING_DISTANCE` calibrated on its distances (ADR-048, ADR-063).
3. **Part 3, speech:** the adapter for `@cf/openai/whisper-large-v3-turbo` and the synthetic recordings (FQ97), scored apart.

Each part ends with a run on `dev`, its report on `evidence` (`gates/gate-b/ai/`). What the first run shows may change a prompt or replace the candidate (ai §2.2: one winner per role after evaluation); that is a PR of its own, with the figures before and after.

## 2. What reaches the provider

- **From the worker only, on `dev` only.** `services/api/src/worker.ts` makes the adapter (`evaluatedModels`) when `MONBRO_ENV` is `dev` and both `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN` are there and look like an account id and an API token; `services/api/src/server.ts`, which serves the app, never makes one (FQ93). The two values reach Fly through `ops ai-keys` alone and are never logged (T57).
- **A call carries** the mode's instructions (code), the context `services/api/src/ai/prompts.ts` builds and, for the one repair, the server's codes for what was wrong. For an evaluation's case the context holds the case's words and tapped values, written for the harness, and what `dev`'s published catalog has near them: every offered category's name, up to twenty products' titles and the brands, both without what looks like a contact detail (T68), up to five categories' attributes, and the local words approved in Studio that the case's own words hold. No account, budget held, zone, shop, price or stock (T68).
- **The catalog's text isn't all from the seeds.** Anyone who opens the app reads it (but for the local words, which are Studio's), and Studio publishes each entry; yet on `dev` the founder can have typed an entry, or published one a shop's form proposed. FQ59 and FQ93 allow synthetic text only and count even the founder's made-up typing as a person's, so FQ103 asked the founder, who allowed the whole published catalog on 22 December 2026.
- **Fly's secrets are the app's, not a process's:** the server that answers the app holds both values in its environment too. Nothing in it reads them (`workers-ai.test.ts` lists the only two files that import the adapter's module).
- **Without the keys** a run stops with its own reason, `no_key` (migration 0046 widens the reasons), and calls nothing. The worker's other jobs go on (T69).

## 3. The adapter (`services/api/src/ai/workers-ai.ts`)

- `POST https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/{model}` with the token as a bearer, no redirect followed, the server's own signal ending it after 8 seconds (ai §15.3), no second try: the app makes none either, so the run measures what a buyer would meet.
- The body: the instructions as the `system` message, the context as the `user` message, so the words stay data (ai §16.1), then the repair's sentence when there is one; `temperature` 0; `max_tokens` 256, ai §2.2's first cap; `stream` false; and JSON Mode with the mode's response as a JSON Schema (`services/api/src/ai/responses.ts`).
- **JSON Mode is unproven for this model** (`docs/LIMITATIONS.md`, 22 December 2026)**:** the model's published input takes `response_format`, while the page of JSON Mode doesn't list it among the models it supports (both read on 22 December 2026). If Cloudflare refuses it, the first ten cases say so with a code and the run stops; the answer is then the instructions alone, a one-line change. The server's validation doesn't depend on it (T67).
- The answer: `result.response`, text or an object JSON Mode already read, and `result.usage`'s counts. Without a count from 1 to the most a call can hold (Cloudflare's own default is 0), a token for two characters, about twice what a text has, so an answer is never read for free.
- **A failure** is `ModelFailure` with a code of the server's own making, never Cloudflare's text (T13, T57): `http_429_3036` (the status and Cloudflare's numeric code), `network`, `timeout`, `no_answer`; `ModelFailure` keeps nothing else as a code. "JSON Mode couldn't be met", which Cloudflare documents as the model's failure, is an empty answer, so the validation refuses it and the repair follows.

## 4. The evaluation

- `WorkerDeps.evaluated` holds the evaluation's models, apart from every other call's: the language model, and part 2's embedding. The fingerprint is of the models it was given, so a run never reads another than its report names.
- A case whose call didn't answer keeps its code (`CaseScore.failed`), and the report counts them by code, beside the answers the server refused.
- **A failed call is counted without tokens,** as the guidance already counts one: Cloudflare may still have worked on a call the server ended, so S13's cost can fall short by one call's price each time, at most about US$0.0002.
- **No search by meaning before part 2:** the index serves the test adapter's vectors, whose nearness is shared words. A live model's context never holds what they found, and the report says that the words weren't embedded.
- **Prices** (Workers AI's pricing page, read on 22 December 2026): US$0.017 a million tokens in and US$0.112 out, in `services/api/src/ai/models.ts` as whole micro-dollars a thousand tokens, 17 and 112. S13 counts a run's calls like any other's.
- **The time:** Cloudflare allows 300 text generations a minute, and the run makes one at a time.

## 5. Tests first

- `services/api/src/ai/workers-ai.test.ts`: the request to the letter (address, headers, body; the words only in the `user` message; nothing else), the answer as text and as an object, the counts and their fallback, each failure's code with neither the token nor Cloudflare's text in any error, the abort, the repair, the keys' shapes.
- `services/api/src/ai/responses.test.ts`: each mode's schema takes answers the validation takes, using every key, and refuses what the validation refuses whatever the context.
- `services/api/src/ai/prompts.test.ts`: each of the validation's codes has its words in the repair, naming its key.
- `tests/src/requests/evaluation-run.test.ts`: a run without the keys stops with `no_key` and calls nothing; a failed call's code is kept and reported; the words aren't embedded.

## 6. On `dev`

1. The founder adds the two secrets to GitHub's environment `dev` (the setup thread has the steps), and `ops ai-keys` stages them; the next deploy gives them to the worker.
2. The founder turns on `ai_request_guidance` and `ai_merchant_guidance` in S14, once the app lane's screens are ready to try: the app's guidance stays on the test adapters.
3. `ai-eval` from `main`: about 1 300 neurons of the 10 000 a day that are free, twice that if every answer needs its repair (`docs/plans/stage-2a-evaluation.md` section 8).
