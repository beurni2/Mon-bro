# Stage 2A, api slice 2, part 3: Trouve-moi ça's guidance sessions, without a model (`api/st2a-ai-module`)

Written on 19 December 2026 by the api thread, after part 2 merged (PR #215, `3b52b5d`). Slice 2's section 4 in `docs/plans/stage-2a-api.md` is too big for one review, so its rest is two PRs: this one, the buyer's session and every tap on it, with no model call; then part 4, `api/st2a-ai-messages` (migration 0039), the buyer's words on the fake adapter (validation and repair, redaction, the cache, the limits on messages, the charges through `recordUsage`, the purge). Later migrations move on by one: retrieval 0040, voice 0041, Studio's AI 0042. Its sources: ai §4.1 to §4.3, §5.1, §5.2, §6.2, §7.1, §7.3, §13.1, §16.2; cat §8.1; the contract's guidance operations (`packages/contracts/src/operations/ai.ts`, `schemas/ai.ts`); T1, T6, T7, T8, T9, T17, T24, T54, T64 to T69; ADR-061; FQ98; FQ100.

Until part 4, `sendIntentGuidanceMessage` stays planned, and `ai_request_guidance` stays off on `dev` (with it off, B05 shows "Guidage indisponible", as now), so a buyer on `dev` never reaches a session that can't take words.

## 1. Migration 0038 (`db/migrations/0038_ai_sessions.sql`)

- **`app.ai_session`**, one row per session:
    - `id` (`aig_…`), `user_id` (the buyer), `mode` (`individual_search` alone, checked by name, `ai_session_mode`, so slice 5 widens it with its branch and lead columns), `status` (ai §4.1's nine), `version` (from 1, one more at each change);
    - `terms` (JSON: the category, the product's entry and version, the requirements, "Je ne sais pas" keys, the condition, the quantity and the budget, each value with its source and whether it waits for a tap: the contract's `IntentGuidanceTerms`, by id), `step` (JSON: the contract's `GuidanceStep`), `candidates` (JSON: at most ten entry ids, best first), `extra_zone_ids` (the zones the buyer added, fixed at creation: the model never moves a zone, T17);
    - `messages_left` (30 at creation, FQ98; part 4 counts them down), `prompt_version` and `response_version` (the mode's, from `services/api/src/ai/models.ts` at creation, ai §12.2);
    - `intent_id` (the request it completed), `created_at`, `updated_at`, `expires_at`.
    - Checks: `expires_at` 24 hours after `updated_at` (FQ98); `completed` exactly when `intent_id` is set; `messages_left` 0 to 30.
    - `app.keep_ai_session` (trigger): the id, buyer, mode, creation, prompt versions and added zones never change (T17); a change moves the version on by exactly one, moves nothing back and never makes it `created` again; the request it completes is its own buyer's; a session in `completed`, `discarded`, `expired` or `failed` never changes again, nor one whose expiry has passed (a change made at or after `expires_at`; part 4's purge writes `expired` keeping `updated_at`). Deleting or truncating is refused: sessions are kept as a request's terms are, and part 4's purge deletes the words, not the session.
    - `read_limit`'s scopes gain `guidance_sessions`.
- No outbox event: nothing reads a session's changes but its buyer. `createIntent` keeps writing `intent.published`.

## 2. The session (`services/api/src/ai/sessions.ts`)

**Terms.** What the buyer chose or confirmed, each value with `source` (ai §5.1). A tap sets `explicit`, or `confirmed` when it repeats a value that waited for one; the server's quantity of 1 is `default`. Part 3 writes no `inferred` value: only part 4's model does. The budget (`max_total_xof`) is the buyer's own, in their session alone (T8), and filters nothing.

**The schema a value is checked against:** the product's version's (the version the session names, T64), else the category's published schema. A value outside it answers INVALID_REQUEST naming `value` (the contract's GuidanceRequirementAnswer), checked as `createIntent` checks a request's requirements (`services/api/src/catalog-entry-rules.ts` `attributesFit`).

**Candidates** (ai §6.2, structured part; part 4 adds the buyer's words, slice 3b the vectors): published entries, at most ten, best first, from the terms alone:

- a variant chosen: that variant, if it meets every required requirement and allows the condition (a condition tap it doesn't allow is refused, INVALID_REQUEST naming `condition`);
- a family chosen: its published variants that meet every required requirement (`app.meets_requirements`, the predicate's own) and allow the condition;
- a category alone: the category's published families and variants (with its subcategories), a variant meeting the required requirements, a family not contradicting those it states;
- nothing yet: none.

Every match is counted (at most 200 by title, more than any category or family of the pilot's catalog holds) and ranked by its registrations in the buyer's zones (`registrationCounts`, the predicate's one caller: T6, T65), then title in French order, then id, the best ten kept; a family counts the branches registering any of its variants, before any requirement (ai §7.3). A candidate grants nothing (T65), and the counts name no branch (T73). They're found and counted again only when the terms they depend on change (ai §4.2): the category, the product, the requirements, the condition; each such tap, and a new session naming a product, takes the account's turn at `countCatalogRegistrations`' limit first (60 in 10 minutes, `catalog_counts`), so a session can't be used to poll a zone's counts past it; a quantity or a budget, given or removed, takes none. The counts are kept with the candidates and read as kept; at each read the cards are drawn from the published catalog, and an entry no longer published is left out, the step drawn again from what's left when it offered one.

**The next step** (ai §5.2), the first that applies:

1. a value waiting for a tap: `confirm_values`;
2. no product: with no category, `describe` (`describe_need`); with candidates, `choose_product` among them; with none, `no_match`;
3. a product with no candidate left (a value or the condition rules every one out): `no_match` (ai §13.1), until the buyer changes a term;
4. a family's required attribute not among the requirements (a request naming the family states each, even one the family states itself: the contract's IntentCreate): `choose_value` (`choose_attribute`, the values its matching variants take when they differ, else the schema's choices) or `enter_value` (`enter_attribute`), reason `required_missing`, not skippable; a choice with more than 20 values, or fewer than 2, goes to `manual` (`manual_form`), where every choice can be chosen;
5. no condition: `choose_value` (`choose_condition`), not skippable;
6. for a family, an optional attribute whose values differ among all its matching variants (not only the ten kept), not stated and not "Je ne sais pas": `choose_value` (`choose_attribute`, the values found among them, never more than 20: one with more isn't asked) or `enter_value`, skippable (ai §5.2: ask only discriminating attributes);
7. otherwise `review` (`review_request`).

The status follows: `created` until the first answer, `ready_for_review` at `review`, otherwise `awaiting_clarification`; `completed`, `discarded`, `expired` and `failed` as below. A session is `expired` once its `expires_at` has passed, at read time (T1), whatever its row says.

## 3. The operations (`services/api/src/intent-guidance.ts`)

Each authorized through `decide`'s new `guidance.own` (its buyer, and the route's mode: T6, T66): anyone else, and the same buyer on another mode's route, NOT_FOUND exactly as a missing session (T7).

- **`createIntentGuidance`** (idempotent): signed in (a guest has no session, ai §16.2). With `ai_request_guidance` off or the month stopped (`app.ai_available(key, at)`), AI_UNAVAILABLE before anything is kept (T69); an added zone not open, ZONE_NOT_ACTIVE; a product not published, NOT_FOUND naming `entry_id`, an older version INVALID_REQUEST naming `version` (as `createIntent`). Each account creates at most 20 sessions in 10 minutes (`read-limits.ts`, `guidance_sessions`; FQ100's default), and one naming a product also takes a `catalog_counts` turn, both in one transaction, all or none: RATE_LIMITED with `retry_after_seconds`, taken before the command's transaction and never on a replay (the app lane's promise, `docs/plans/stage-2-read-limits.md`). 201 `IntentGuidance`.
- **`getIntentGuidance`:** the session as it stands, no model call; an expired one reads `expired`.
- **`answerIntentGuidance`** (idempotent, `If-Match`): the contract's eight kinds, applied directly (ai §4.2). A stale version VERSION_CONFLICT with `current_version`; expired SESSION_EXPIRED; `completed`, `discarded` or `failed` STATE_CONFLICT. A category that isn't offered, a product not published: NOT_FOUND naming the id. A new category forgets the product, the requirements and the "Je ne sais pas" keys (they were the other schema's); a new product keeps the requirements its schema has, and its category. "Je ne sais pas" only for an optional attribute (INVALID_REQUEST naming `key` otherwise), and it removes a value stated for it. `clear` as the contract says, the quantity back to its default of 1. Works with the AI switch off (T69: taps go on).
- **`discardIntentGuidance`** (idempotent, no `If-Match`): `discarded`; one already discarded, expired or failed answers as it is; `completed` STATE_CONFLICT.
- **`createIntent`** with `guidance_id`: the session's buyer and mode read without a lock and `decide` asked (`guidance.own`), then the session locked; another buyer's or a missing one NOT_FOUND naming `guidance_id` before anything is written, nothing of theirs locked; an open one becomes `completed`, naming the request, in the same transaction; one expired, discarded, failed or already completed is left as it is. Nothing is read from it: the body states every term (T67).

**Locks** (ADR-061): a command takes its receipt and the shared advisory locks first, then the session `FOR UPDATE`, then reads the clock (T1). Two taps on one version settle as one applied and one VERSION_CONFLICT; a tap racing `createIntent` is applied before it or refused after it, the session completed either way. `createIntent` locks the session after the switches' lock and before the buyer's uploads (the last of its locks before the clock). No command locks two sessions; no lock is held across a model call (none here).

**Projections** (T9): `IntentGuidance` and its nested objects in the `self` audience alone, the scanner's copy the same.

## 4. Tests first

- `services/api/src/ai/sessions.test.ts`: the step order above on a family, a variant, a category alone and nothing; a tap's source (explicit, confirmed); a confirmed value never overwritten by anything but a tap; "Je ne sais pas" never a requirement and never asked again; a required attribute never skippable.
- `tests/src/requests/guidance.test.ts` (Postgres; in `requests/`, which `tests/vitest.db.config.ts` already runs):
    - creation with no product, with a family, with a variant; AI_UNAVAILABLE with the switch off and with the month stopped, nothing kept; ZONE_NOT_ACTIVE; RATE_LIMITED past 20 and a replay never limited;
    - every answer kind; a stale `If-Match`; a replay with the same body and a changed one (IDEMPOTENCY_MISMATCH); NOT_FOUND for another buyer's session, and for this buyer's session id on another mode's route;
    - candidates narrowed by a required requirement, ordered by registrations in the buyer's zones; an entry archived since left out at the next read; the counts the predicate's;
    - SESSION_EXPIRED 24 hours after the last change under the fake clock, the read `expired`, the expiry moved by each change;
    - discard and its replay; `createIntent` with `guidance_id`: completed, another buyer's NOT_FOUND with nothing published, an expired, a discarded and a completed one left as they are;
    - a product at an older version at creation; a condition a chosen variant doesn't allow; `no_match` once a value rules out every variant; the counted reads each tap and a product at creation take, none for a quantity or a budget;
    - two taps at once on one version, and a tap racing `createIntent`, on real connections;
    - migration 0038's rules: the fixed columns and zones, one version up, `messages_left` never rising, never `created` again, the completed request its own buyer's, an ended session frozen, DELETE and TRUNCATE refused;
    - the budget in the buyer's own answer and receipts alone.
- The privacy matrix: rows for the four operations, each other role answering as for a missing session (T7), and `createIntent` naming another buyer's session; the leak scanner over every answer. The world plants the buyers' sessions in each state a command meets, each budget a sentinel for its buyer alone, and switches the platform's `ai_request_guidance` on (and off again after every part, if it switched it on), so every person may start one.
- Same buyer on another mode's route: `services/api/src/authz/decide.test.ts` (`guidance.own` with another `routeMode`), since slice 5 builds the other modes' routes.

## 5. Left to part 4

`sendIntentGuidanceMessage`; `app.ai_message` and `app.ai_cache`; the fake adapter, its prompts kept under test for the leak scanner; validation and its one repair; redaction (T68); `messages_left`; one model call at a time per account; a cap on an account's messages over time, so one account can't spend the month (ai §15.3); usage rows and charges; the purge; ai §18.2's items. Part 3's tests stay.
