# Stage 2A, slice 6: Studio's AI operations (api lane)

**Branches:** part 1 `api/st2a-studio-ai` (no migration), part 2 `api/st2a-studio-vocabulary` (migration 0043), part 3 `api/st2a-studio-demand` (migration 0044), each from `main`.

**Sources:** ai §15.1, §16.2, §17 and its table "Founder Studio & operations"; cat §3.1, §13.3; FQ63, FQ94, FQ95, FQ98; ADR-041, ADR-047, ADR-048, ADR-061; T6, T9, T38, T54, T57, T68; the contract's eight operations still planned for slice 6 (`services/api/src/routes.ts` `PLANNED`), as `docs/plans/stage-2a-contract.md` and its update of 19 December 2026 describe them. `docs/plans/stage-2a-api.md` section 8 is this slice's first sketch; this plan replaces it.

The web lane builds S13 and S02 / Vocabulaire on the contract and its mock already (`apps/studio/src/usage.test.ts`, `vocabulary.test.ts`); each part makes some of those pages work on `dev`.

## 1. The parts

1. **Part 1, AI usage** (`getStudioAiUsage`): S13's AI overview read from migration 0037's `app.ai_usage`, one row per call or cache answer. No migration, nothing recorded that isn't recorded today.
2. **Part 2, the vocabulary** (`listStudioVocabulary`, `getStudioVocabularyTerm`, `createStudioVocabularyTerm`, `updateStudioVocabularyTerm`, `retireStudioVocabularyTerm`): migration 0043, the terms and their changes; the buyer's and Mes produits' interpretation read the active terms. Planned in this file before its branch starts (section 3).
3. **Part 3, unmet demand and the catalog's measures** (`listStudioUnmetSearches`, `getStudioCatalogMeasures`): migration 0044, the unmet searches counted under FQ94's rule, and the measures cat §13.3 names that nothing counts yet. Planned in this file before its branch starts (section 4).

The split keeps each PR small and lets S13's first page work on `dev` at once; the migrations stay in the api lane's order.

## 2. Part 1: `getStudioAiUsage`

`GET /v1/studio/ai/usage?period=…`, for Studio's admin and finance (`decide`'s `studio.call` with the operation's `studioRoles`; support FORBIDDEN, a guest UNAUTHENTICATED; T6). Read only, one transaction, the clock sampled first (T1).

- **The period** (`services/api/src/ai/usage.ts` `periodBounds`, pure, from the server's `now` cut to the millisecond, as the answer's `to` writes it; Africa/Ouagadougou's time is UTC): `today` from 00:00 today; `last_7_days` from 00:00 six days ago; `this_month` from the month's first instant; each to `now`, excluded; `last_month` the month before, whole, to this month's first instant. A row counts when `from ≤ at < to`.
- **The figures**, from the rows alone, never their sessions, accounts or words (T68):
    - `requests`: rows whose outcome isn't `cache_hit` (a call, whatever its outcome);
    - `input_tokens`, `output_tokens`, `cost_usd_micros`: sums (whole numbers; a cache answer carries none);
    - `audio_seconds`: the rows' `audio_ms` summed, then rounded down to the second, a failed transcription's recording included, as its cost counts it;
    - `cache_hits`: `cache_hit` rows, a language model's validated answers and an embedding's vector a session kept (`services/api/src/guidance-messages.ts` `prepared`); `errors`: `error` and `timeout`; `policy_rejects`: `policy_reject`;
    - `latency_median_ms` and `latency_p95_ms`: `percentile_disc(0.5)` and `(0.95)` over the calls' `latency_ms`, cache answers left out, absent when no call is counted;
    - `cache_share_basis_points`: over a language model's rows alone, cache hits × 10 000 ÷ (calls + cache hits), rounded down; absent where there's neither (the indexing, an embedding or speech model, a mode whose language rows are all the test adapter's). The contract said the cache answered no embedding; the query vector's cache (ADR-063) does, so this PR corrects `cache_hits`' and the share's descriptions, the shape unchanged.
- **The groupings:** `total`, `by_mode` and `by_model` count every provider but `fake`; `test_adapter` is `fake`'s rows together, absent when there are none; `rows` count every provider, `fake` included. Each grouping's medians and percentiles come from its own calls in one query (`GROUPING SETS`), never from the rows'. Orders, sorted in the handler: modes in AiMode's order, then the indexing (no mode); roles in AiRole's order; provider and model in code-point order (JavaScript's `<` on the contract's printable-ASCII names).
- **The answer:** `send(reply, 200, "studio", "StudioAiUsage", …)` through the studio audience's whitelist (`authz/projections.ts`, and the scanner's): `period`, `from`, `to`, `total`, `by_mode`, `by_model`, `test_adapter`, `rows`, `server_time`; no account, session, prompt, text or budget field exists to leak.

### Tests first

- `services/api/src/ai/usage.test.ts`: each period's bounds at a month's first instant, the last instant of a month, 1 January (last month is December of the year before), a leap year's 29 February and 1 March; `to` is `now` for an open period.
- `tests/src/studio/ai-usage.test.ts`, each test on a month of its own far from every other file's clock, its rows taken away at the end (as `tests/src/studio/ai-budget.test.ts`):
    - roles: admin and finance 200, support FORBIDDEN, a guest UNAUTHENTICATED;
    - an empty period: zeros everywhere, no latency, no share, no `test_adapter`, empty `by_mode`, `by_model` and `rows`;
    - figures: calls, errors, timeouts, policy rejects and cache answers in each mode and the indexing; the sums; the medians and 95th percentiles by nearest rank from the calls, cache answers left out; the share rounded down; `audio_seconds` rounded down from the summed milliseconds;
    - the test adapter kept apart: out of `total`, `by_mode` and `by_model`, in `test_adapter` and `rows`; a mode with only `fake` language calls has no `by_mode` item;
    - each period's edges: a row at `from` counts, one at `to` doesn't; last month's last microsecond counts, this month's first doesn't;
    - the orders of `by_mode`, `by_model` and `rows`;
    - a period that isn't one of the four: INVALID_REQUEST naming `period`.
- The privacy matrix (`tests/src/privacy/matrix.ts`): a row for `getStudioAiUsage` with the world's usage (admin and finance 200, support FORBIDDEN, the rest UNAUTHENTICATED or FORBIDDEN as for the budget), the scanner reading the answer against the studio whitelist.

## 3. Part 2: the vocabulary (to plan in full before `api/st2a-studio-vocabulary` starts)

Migration 0043's terms (category, attribute value, clarify) with their changes, versioned, compared folded (`app.fold`) so one active term holds a phrase; the five operations as the contract states them, each write one command (T54) with its reason, retirement kept with its history (ai §16.2). The interpreter's context reads the active terms as data, never as instructions (T68), and a clarify phrase asks `choose_category` (ai §5.2). No catalog version and no search index (ADR-041).

## 4. Part 3: unmet demand and the measures (to plan in full before `api/st2a-studio-demand` starts)

Migration 0044 counts a search that found nothing published under FQ94's rule (the folded term without digits or contact details, its category and month, the account only to count distinct accounts, dropped at the end of the following month); `listStudioUnmetSearches` lists a term from three accounts in the month. `getStudioCatalogMeasures` counts cat §13.3's measures over a period; what nothing records yet (Mes produits sessions ended in a registration, the predicate's refusals) is recorded from this part on, and the plan says how each count reads before that.
