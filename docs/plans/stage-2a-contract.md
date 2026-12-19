# Stage 2A, api slice 1: the contract (`api/st2a-contract`)

Written on 18 December 2026 by the api thread, after the api lane's plan merged (PR #208, `ed9fd55`) and the founder said "start Stage 2A" (20:39 UTC, in the app thread). It declares every Stage 2A operation in `packages/contracts`, with an example each, so the app and web lanes build on the mock while the api lane builds the routes (`docs/plans/stage-2a-api.md` section 3). Its sources: ai §4, §5, §11, §13, §15 to §17; cat §11.2, §13; `docs/TECH-DESIGN.md` section 9; T7, T8, T9, T13, T14, T47, T54, T57, T66 to T70; ADR-031, ADR-047 to ADR-049, ADR-060; FQ63, FQ93 to FQ98; the web lane's `stage-2a-web.md` section 7 and the app lane's `stage-2a-app.md` section 5.

Nothing here serves a request: every new operation is in `services/api/src/routes.ts` `PLANNED`, which the API doesn't register, so it answers as a path it doesn't serve until the slice named there builds it.

## 1. Shapes

- **Three sessions, three schemas** (T66, T8): `IntentGuidance` for Trouve-moi ça's buyer (`individual_search`), `ProductSelectionGuidance` for Mes produits (`merchant_product_selection`) and `OfferGuidance` for M06 (`merchant_private_offer`). Each has its own paths, so no operation can answer one mode's session on another's route, and only the buyer's carries a budget (`IntentGuidanceTerms.max_total_xof`, from the buyer's own words and confirmed by a tap, T8).
- **The step to draw:** `GuidanceStep` names a component, a question by its key (`GuidanceQuestion`, a closed list the app's strings hold) and the ids to offer (category, attribute and choice ids, candidates by entry id), never a sentence (T47, T67), and why it asks (`GuidanceReason`: an ambiguous term, conflicting values, a negation, an unknown specification, unclear speech). ai §13.1's NO_MATCHES is the step `no_match`, and a model that fails twice is the step `manual`, so the answer always carries the session as it stands.
- **Values with their source:** each requirement, condition, quantity and budget the session holds says whether the buyer chose it, confirmed it, kept a default or it was inferred and waits for a tap (`GuidanceValueSource`); an inferred value is never sent to `createIntent` (ai §5.1).
- **The candidates:** published catalog entries as `searchCatalog` answers them, each with its registration count in the buyer's zones (`CatalogCount`'s meaning), in the same answer (the app lane's ask).
- **Messages:** a POST under an `Idempotency-Key`, which is the app's message id (ai §13.1), with `If-Match` for the session's version: ai's SESSION_VERSION_CONFLICT is the contract's VERSION_CONFLICT, and a changed body under the same key is IDEMPOTENCY_MISMATCH (T54).
- **Voice:** `VoiceConsent` per account (FQ96's default), with the disclosure's version; a recording's ticket (one `PUT` to a signed URL, as an upload's) and its transcription, which answers the transcript in the same call (ADR-060 deletes the recording as it ends).
- **Studio:** the models, the budget (micro-dollars, FQ95), the usage by period, the unmet searches (FQ94), cat §13.3's measures, the vocabulary and the indexing jobs; the budget's state on the overview and an entry's index status, both optional so Studio's typed fixtures still compile. The spending's schemas say "spending", never "budget", so the T8 guard's words stay the buyer's (`contract.test.ts`: a property naming a budget is the buyer's own). The AI switches wait (section 2).

## 2. Operations

35 operations, each with its examples, so the mock (Prism, from `openapi.json`) answers every one. A discard and a tap are `POST`s under an `Idempotency-Key`, as the contract's other ends are (`closeIntent`, `withdrawOffer`), never a `DELETE` or a `PATCH`: a retry on a weak connection gets the first answer back (T54).

| Operation | Method and path | Built by |
|---|---|---|
| `createIntentGuidance` | `POST /v1/intent-guidance` | slice 2 |
| `getIntentGuidance` | `GET /v1/intent-guidance/{guidance_id}` | slice 2 |
| `sendIntentGuidanceMessage`, `answerIntentGuidance`, `discardIntentGuidance` | `POST …/{guidance_id}/messages`, `…/answers`, `…/discard` | slice 2 |
| `getVoiceConsent`, `recordVoiceConsent` | `GET`, `POST /v1/me/voice-consent` | slice 4 |
| `withdrawVoiceConsent` | `POST /v1/me/voice-consent/withdrawal` | slice 4 |
| `createIntentGuidanceRecording`, `transcribeIntentGuidanceRecording` | `POST /v1/intent-guidance/{guidance_id}/recordings`, `…/recordings/{recording_id}/transcription` | slice 4 |
| `createProductSelectionGuidance`, `getProductSelectionGuidance`, `sendProductSelectionGuidanceMessage`, `answerProductSelectionGuidance`, `discardProductSelectionGuidance` | `/v1/branches/{branch_id}/product-guidance`, `/{guidance_id}` and its `messages`, `answers`, `discard` | slice 5 |
| `createProductSelectionRecording`, `transcribeProductSelectionRecording` | `POST …/product-guidance/{guidance_id}/recordings`, `…/recordings/{recording_id}/transcription` | slice 5 |
| `createOfferGuidance` | `POST /v1/branches/{branch_id}/leads/{intent_id}/offer-guidance` | slice 5 |
| `getOfferGuidance`, `sendOfferGuidanceMessage`, `answerOfferGuidance`, `discardOfferGuidance` | `/v1/branches/{branch_id}/offer-guidance/{guidance_id}` and its `messages`, `answers`, `discard` | slice 5 |
| `getStudioAiModels`, `getStudioAiBudget` | `GET /v1/studio/ai/models`, `/v1/studio/ai/budget` | slice 2 |
| `getStudioAiUsage`, `listStudioUnmetSearches`, `getStudioCatalogMeasures` | `GET /v1/studio/ai/usage`, `/v1/studio/ai/unmet-searches`, `/v1/studio/catalog-measures` | slice 6 |
| `listStudioVocabulary`, `getStudioVocabularyTerm`, `createStudioVocabularyTerm`, `updateStudioVocabularyTerm`, `retireStudioVocabularyTerm` | `/v1/studio/ai/vocabulary`, `/{term_id}` (`PUT` to change, with `If-Match`), `/{term_id}/retirement` | slice 6 |
| `listStudioIndexingJobs`, `getStudioIndexingJob`, `retryStudioIndexingJob` | `/v1/studio/indexing-jobs`, `/{job_id}`, `/{job_id}/retry` | slice 6 |

M06's guidance takes no voice (the app lane's plan, section 2.4), so only the buyer's session and Mes produits' have recordings. **Studio's roles:** admin for every page; finance also reads the spending and the usage (spec §32: finance for money); support also reads the unmet searches (FQ94's default: admin and support); cat §13.3's measures are admin's alone, as the catalog editor they lead to is.

**Errors:** AI_UNAVAILABLE, SESSION_EXPIRED and VOICE_CONSENT_REQUIRED (409), AUDIO_TOO_LONG and AUDIO_UNCLEAR (422), each with its French message in `strings/shared.errors.json`; ai §13.1's SESSION_VERSION_CONFLICT is the contract's VERSION_CONFLICT, its NO_MATCHES the step `no_match`, and its AI_INVALID_RESPONSE and INVALID_MODE_ACTION the step `manual` after the one repair, so a message always answers the session.

**Changed, all optional, so no other lane's typed fixture breaks:** `StudioOverview.ai_spending` (S01's line; a new example, `ai_spending`, beside the unchanged `empty` and `pilot`); `StudioCatalogEntry.index_status` (a new example, `indexed`); `IntentCreate.guidance_id` (the session a request came from, which completes it and keeps its transcript for the request's life, T70; taken from slice 2).

**Not here: the AI switches.** `FeatureKey`'s four AI keys, the `platform` scope and AI_LOCKED (the api lane's plan, slice 2) wait: Studio builds its switch words' string keys from the contract's `FeatureKey` and `FeatureScope` (`apps/studio/app/(studio)/parametres/interrupteurs/words.ts`, `flow.tsx`), so widening them before the web lane has those words fails Studio's typecheck, and that file is the web lane's. The web lane adds its words first; the keys follow in a small contract PR or with slice 2, whichever comes first (asked through the coordinator, 18 December).

**Update, 19 December 2026 (`api/st2a-contract-usage`, at the web lane's ask for S13's AI usage, handoff 4's F11):** `StudioAiUsage` gains `total`, `by_mode`, `by_model` and `test_adapter`, so Studio shows the API's own sums and shares and adds nothing up: `total`, `by_mode` and `by_model` count the live models' calls, the test adapter's apart in `test_adapter` (absent when it wasn't used); each median and 95th percentile from the calls themselves; `cache_share_basis_points` (cache hits over a language model's calls and the cache hits, rounded down) wherever there were such calls or hits to count, so never on the indexing's item or an embedding or speech model's, since the cache answers neither an embedding nor a transcription, and Studio shows its absence as not applying. Each figure is said in migration 0037's terms (a cache answer is no call), the latencies by nearest rank and absent where no call is counted. `rows` keep their fields, the test adapter's included, now in a stated order (by mode, then role, provider and model). A period is `from` included, `to` excluded. `createProductSelectionGuidance` and `createOfferGuidance` name `ai_merchant_guidance` as one switch for Mon Bro as a whole, at the `platform` scope (PR #212), where they said "off for the branch". The route stays slice 6's.

## 3. Tests first

- `packages/contracts/src/contract.test.ts`: every new operation keeps every endpoint's rules (the `every operation` block, 207 operations now); the budget reaches only the buyer's own request and guidance operations (T8); a recording's signed URL only in its ticket, a model's token counts only as whole numbers in Studio's usage (T13); each mode's session answered only on its own paths, with its mode a constant and no other mode's fields (T66); the shop's session on a lead pinned field by field, with no budget, buyer, note or fees (T8, T67, T68); a message of at most 500 characters and a tap that can't claim its own source (FQ98); a recording within 1 MB and its transcript reached only by the two transcriptions (T70); Studio's AI pages with no words, transcript, prompt, budget, person, URL or secret, money in micro-dollars, and their roles (T57, T68; FQ95); AI_UNAVAILABLE only where a model would answer. `mock.test.ts`: every new read answers from the mock.
- `services/api/src/app.test.ts`: every new operation is planned, none registered.
- `apps/mobile/tests/api-shapes.test.ts` (the app lane's) passes on the new examples.
