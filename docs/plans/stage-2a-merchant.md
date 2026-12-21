# Stage 2A, api slice 5: the shops' guidance (`api/st2a-merchant-guidance`, `api/st2a-offer-guidance`)

Written on 21 December 2026 by the api thread, after slice 4 merged (PR #242, `c7678cf`) and `main`'s lint was given its heap (PR #245, `4506157`). It builds `docs/plans/stage-2a-api.md` section 7: Mes produits' search (`merchant_product_selection`, M07) and the private offer's guidance (`merchant_private_offer`, M06), the contract's twelve operations that slice 1 planned (`packages/contracts/src/operations/ai.ts`, `services/api/src/routes.ts`). Its sources: ai §3, §3.1, §4.2, §5.1, §5.2, §7.2, §11.2, §12.1, §12.2, §13.1, §15.1, §15.3, §19; cat §5.2; FQ41, FQ53, FQ69, FQ98, FQ100; ADR-047, ADR-061, ADR-063, ADR-064; T1, T6 to T9, T20, T22, T24, T54, T65 to T70.

The app's half is on `main` already, built on the contract and its examples: M07's guided search (`apps/mobile/src/pro/guided.ts`, PR #219) and M06's offer guidance (PR #223). M07 lists the candidates that are models alone (FQ53: a family is never registered) and draws each step only through its own strings; M06 fills its form from the draft and sends with `createOffer`.

Two PRs, so each is reviewed whole:

| Part | Branch | What | Migration |
|---|---|---|---|
| 1 | `api/st2a-merchant-guidance` | The session table's three modes; Mes produits' search: its seven operations, voice included; the message pipeline shared by every mode | 0042 |
| 2 | `api/st2a-offer-guidance` | The private offer's five operations on a lead | none |

Slice 6, Studio's AI, moves to migration 0043.

## 1. Migration 0042 (`db/migrations/0042_merchant_guidance.sql`)

`app.ai_session` takes both of the shops' modes at once, so part 2 needs no migration. Expansion only (T59): every row 0038 to 0041 made still holds.

- **`mode`** among the three (`individual_search`, `merchant_product_selection`, `merchant_private_offer`).
- **`branch_id`**, the branch a shop's session is bound to: none for the buyer's mode, required for a shop's (`(mode = 'individual_search') = (branch_id IS NULL)`).
- **`lead_intent_id`** and **`lead_revision`**: the request and its revision a private offer's session answers, both or neither, and only in that mode. They aren't `intent_id`, which stays the request a buyer's session completed.
- **`terms`** checked by mode: the buyer's IntentGuidanceTerms as 0038 checks them; Mes produits' filters, with `attributes` (at most 40) and `unknown_keys` arrays; the offer's draft, an object.
- **`candidates`**: at most 10 for the buyer's mode (as now), 20 for Mes produits, none for the offer.
- A shop's session never completes: `completed` stays the buyer's mode alone (the contract's GuidanceStatus: "a shop's sessions ending only by discard or expiry").
- `app.keep_ai_session` keeps the branch and the lead with the account, the mode and the first instant; nothing else in it changes.
- No new index: every operation names its session, and the purge reads by expiry (0039's index).

## 2. Who may (T6, T7, T20)

One new action in the authorization module (`services/api/src/authz/decide.ts`), `guidance.branch`, with the path's branch, the task the mode needs and, for an existing session, its account, branch and mode as the database has them:

1. **The branch first:** Mes produits' mode needs a catalog task there (`CATALOG_TASKS`, as `catalog.register`: the owner, a manager, a sales clerk; FQ41); the private offer's, `answer_requests` (as `createOffer`). The branch's other staff FORBIDDEN, anyone else NOT_FOUND (the contract's SELECTION and OFFER texts).
2. **Then the session:** its own account alone, at that branch, on its own mode's route. Another staff member's session, even at the same branch, another branch's, another mode's, and none at all answer NOT_FOUND alike (T7, T66).

So a staff member without the task learns FORBIDDEN whatever the session id, and nothing about whether it's there. A session is its maker's: the messages it takes and the account's one model call are an account's (FQ98), and no other staff member reads a colleague's words. ai §3.1 asks each endpoint to check the owner as well as the actor's role, staff permissions and branch, so the session's own account is required on top of the task. The grants change while a session is open, so each command asks the policy twice, as `registerBranchProducts` does: before any lock, then once the session is locked, with the caller's grants held and the clock read after them (`services/api/src/pro.ts` `caller`; T1, T20, T54). A grant revoked or ended while a command waits for the session refuses it (`SessionPolicy`'s `first` and `locked`).

## 3. Mes produits' search (part 1)

**The filters** (`terms` in this mode, the contract's ProductSelectionFilters): a category, a brand, attributes' values (no importance: each one a filter), `unknown_keys` ("Je ne sais pas"), a condition (`new` or `used`), each with its source and whether it waits for a tap; and, kept in the row alone, whether the shop answered "Je ne sais pas" to the condition, so it isn't asked again.

**The candidates:** published variants alone, never a family (FQ53; M07 ticks models), in an offered category, within the session's category and its subcategories even while the category waits for a tap (as the buyer's candidates are), then matching every other filter that doesn't wait for one: the brand as the catalog folds it (`app.fold`, as `searchCatalog`'s `brand`), each attribute's value as `app.meets_requirements` reads a required one, and the condition among those the variant's published version allows. In French title order, then id, at most 20 kept; `registered` when the branch holds a registration of it that isn't removed, in the filters' condition when one is set. Nothing is counted across branches (T73), so a tap or a message takes no turn at the counted reads, and every tap and message retrieves the candidates again; a session's creation takes `guidance_sessions`' (FQ100), as the buyer's does.

**The step** (`nextSelectionStep`), the first that applies:
1. a value waiting for a tap: `confirm_values`;
2. no category and no brand: `describe` (`describe_product`);
3. nothing matching: `no_match`;
4. one match: `review` (`review_selection`);
5. the condition, unless set or answered "Je ne sais pas": `choose_value` (`choose_condition`), skippable;
6. while more than 5 match, an attribute of the category's schema they differ on, not filtered, not answered "Je ne sais pas", with at most 20 values: `choose_attribute` or `enter_attribute`, skippable;
7. otherwise `choose_product` among the candidates, in their order.

Steps 4 and 7 read `ready_for_review` (the contract's example); the others `awaiting_clarification`, or `created` before anything was answered. The brand is never a step: M07 has its own picker (the contract's GuidanceQuestion). Five is this plan's choice of how many models a shop compares at a glance, reversible.

**Taps** (`answerProductSelectionGuidance`, no model, the switch on or off, T69): a category offered (another one forgets the attributes and the "Je ne sais pas" keys; the brand stays), a brand some published variant has (spelt as most of them spell it, as `listCatalogBrands` does; another INVALID_REQUEST naming `brand`), a value of the category's schema, "Je ne sais pas" on one of its keys, a condition, or a filter cleared (`condition` cleared is the condition's "Je ne sais pas"). The same value as one waiting confirms it; a different one replaces it as explicit.

**Words** (`sendProductSelectionGuidanceMessage`), through the pipeline of section 5, with `ai_merchant_guidance`:
- **The context** (`services/api/src/ai/prompts.ts`): the offered categories; the brands of published variants that the words name by ADR-041's word starts or that the filters' category holds, at most 20; the published variants the words name and those found by meaning in the places left (ADR-063's step, as for the buyer: the shop's words without contact details or amounts, embedded with no transaction open); their categories' schemas, at most five; the filters by key, each marked chosen when tapped or confirmed; the words, cleaned. Never the branch, the account, a registration, a price or stock (T68).
- **The answer** (response version 1): `category`, `brand` (one of the context's), `attributes` (keys and values of the category's schema, a number said among the words' numbers), `unknown_keys`, `condition` (`new` or `used`), `next` and `clarification`, validated as the buyer's are (`services/api/src/ai/validate.ts`); no product, quantity or price key, so none can pass.
- **The merge** (`services/api/src/ai/selection.ts`): what the shop tapped or confirmed is never replaced, and a different value proposed is the step's question (`conflicting_values`), merging nothing; a brand contradicting a chosen one merges nothing and asks nothing, since no step names it. Words from a transcript make every value wait for a tap but the category (T70), the brand included.
- **The fake's rules** (`services/api/src/ai/language.ts`, by mode): the category its name names, else the one the named variants share; the brand whose words the text starts; numbers before units, yes for a named boolean, a choice by its label, negations asked about; neuf or occasion. It reads no amount.

**Voice:** `createProductSelectionRecording` and `transcribeProductSelectionRecording` are slice 4's two operations on Mes produits' sessions (`services/api/src/voice.ts`, by mode): the same consent, limit, URL, transcription, deletion and sweep, the policy of section 2, the usage charged to this mode. `voice_available` as for the buyer: `ai_voice` on and the session open. As for the buyer, the recording's two operations ask `ai_voice` alone, so with `ai_merchant_guidance` off a recording is still transcribed and its words then fail at the message (AI_UNAVAILABLE, the session failed); after the locks, each asks the policy again with the grants held (section 2).

## 4. The private offer (part 2)

- **The binding:** `createOfferGuidance` on the path's lead, at its current revision, as `createOffer` stands on it (`services/api/src/offers.ts` `standing`): the predicate first, so a request the branch can't read is NOT_FOUND exactly as a missing one, and one that ended for the branch STATE_CONFLICT (FQ69). Every later operation asks again, after the session's lock, in T24's order (ADR-061, ADR-064: the session `FOR UPDATE`, the account's model call when a message leases or ends it, then the request `FOR SHARE`, then the clock): the lead lost (eligibility gone, the request closed or expired) answers as `createOffer` would, and a revision the request has left OFFER_STALE, the shop starting again on the current one. `getOfferGuidance` and the discard read the lead as `getLead` does.
- **The draft** (`terms` in this mode, the contract's OfferGuidanceDraft): `registration_id` among the lead's `matches` alone (`leads.ts` `leadMatches`, exact then alternatives), `unit_price_xof`, `warranty_months` and `valid_until`; never the note, the fees, the quantity (the request's), photos or stock (T22). A price or a validity read from words waits for a tap whatever its source (the contract's `confirmation_required`).
- **The context:** the lead as `getLead` shows it and no more (its product, requirements, condition, warranty asked, quantity, revision and expiry), the branch's matching registrations by id and product, and the words cleaned. Never the budget, the buyer, the request's description or photos, another branch's offer, or anything of the branch's other leads (T8, T10, T68).
- **The answer:** `registration_id` (one of the context's), `unit_price_xof` and `warranty_months` (each among the words' numbers), `valid_for` (`{"days": n}` or `{"hours": n}`, among the words' numbers), `explain` (an attribute key of the lead's requirements, for `explain_requirement`), `next`. The server computes `valid_until` from `valid_for` by its own clock (T1) and proposes it only when it's at most the request's expiry; past it, nothing is proposed and M06's form asks. A price over `createOffer`'s total ceiling, or of zero, is invalid.
- **The step:** `explain_requirement` with its key when asked; `confirm_values` while a value waits; `choose_registration` among the matches when more than one and none is chosen; `review_offer` once the draft holds a registration and a price; else `describe_offer`.
- **Taps** (`answerOfferGuidance`): any of the four fields, at least one, each against the same rules; the same value as one waiting confirms it.
- **T8:** the session reads no budget, so a draft whose total is above the buyer's budget is answered exactly as one below it; a test proves the two answers equal, field by field.
- **As built** (`services/api/src/offer-guidance.ts`, the rules in `services/api/src/ai/offer.ts`, the context in `ai/prompts.ts` `offerContextOf`, the validator `ai/validate.ts` `validatedOffer`, the fake `ai/language.ts` `fakeOfferAnswer`):
    - `choose_registration` is drawn with the component `choose_product`, its ids in GuidanceStep's `registration_ids` (at most ten), which the branch's projection alone lists (`authz/projections.ts` `SHOP_GUIDANCE_STEP`).
    - The locks: a session made, under its key, takes geography and the switches shared, the caller's grants `FOR SHARE`, the request `FOR SHARE`, then the clock. A tap takes geography shared, the session `FOR UPDATE`, the grants, the request, then the clock. A message's lease takes the session and the grants and reads the lead with no lock on the request, refusing a lost lead, an ended one or a left revision before any model call; its answer takes the session, the grants, the lease `FOR UPDATE`, and only then the request `FOR SHARE` and the clock (`SessionPolicy.afterCall` in `services/api/src/guidance-messages.ts`), so a revision written while the model read answers OFFER_STALE with nothing merged. Each answer that holds the request also asks `leadMatches` again, a lead with no match left NOT_FOUND, as `createOffer` does. The matches are in the lead's own order (`getLead`'s: exact, then alternatives, each by variant, then condition), named to the model by their published title. `getOfferGuidance` and the discard read the lead as `getLead` does, so they go on for a lead revised or ended for the branch, and a lead the branch can no longer read is NOT_FOUND to them too.
    - The statuses: `created` first; `ready_for_review` once the draft holds a registration and a price, whatever still waits for a tap; `awaiting_clarification` otherwise, and after `explain` or `manual`.
    - The words: a price, a warranty and a validity (`valid_for` in days, at most 30, or hours, at most 720) each a whole number the words hold as written (`ai/validate.ts` `wholeNumbersIn`: "145 000" is one number, never 145 or 0); a registration named or, with one match, inferred once the words say anything else; `explain` a key of the lead's requirements. The words are embedded for no search (`MessageMode.embeds` false): the context searches nothing. No voice: `voice_available` is false, and a message naming a recording answers NOT_FOUND naming `recording_id`.

## 5. One message pipeline for every mode

The buyer's message (`services/api/src/intent-guidance.ts`: `leaseCall`, `prepared`, `readWords`, `answerWords`) moves to `services/api/src/guidance-messages.ts`, unchanged in what it does, given a mode: its operation id, its switch, its policy, the extra checks its lease makes (the lead's standing for the offer), whether it embeds the words, its context, its validator and its merge. `sessionCommand` (taps and discards) moves with it. The buyer's mode keeps every answer it gives today: `tests/src/requests/guidance*.test.ts` and `voice.test.ts` run unchanged and prove it.

## 6. Tests first

- **Migration** (`tests/src/db/ai-sessions.test.ts`): each mode's columns and checks (a buyer's session with a branch, a shop's without, a lead outside the offer's mode, a shop's `completed`, 21 candidates); the trigger keeping the branch and the lead.
- **Authorization** (`services/api/src/authz/decide.test.ts`): `guidance.branch` for each role of section 2, a session of another staff member at the same branch NOT_FOUND, a staff member without the task FORBIDDEN whatever the session.
- **Pure rules** (`services/api/src/ai/selection.test.ts`, `prompts.test.ts`, `validate.test.ts`, `language.test.ts`): each tap, each step's order, the merge's chosen values and conflicts, spoken words waiting, the context's fields (no branch, registration, price or stock), the validator refusing a product, a quantity, a price or a brand not given.
- **The flows** (`tests/src/requests/product-guidance.test.ts`): a session at the branch; the switch off AI_UNAVAILABLE; taps narrowing the candidates, `registered` by condition, a family never a candidate; words to filters on the fake; the same key replayed with no second call; a stale `If-Match`; 30 messages; one call at a time across a buyer's and a shop's session of one account; a recording transcribed and sent; a staff member's grant revoked mid-session FORBIDDEN or NOT_FOUND; the discard.
- **Part 2** (`tests/src/requests/offer-guidance.test.ts`; the rules in `services/api/src/ai/offer.test.ts`, the context, the validator and the fake in `ai/offer-words.test.ts`): the lead lost before a message refused (T65); a revision OFFER_STALE; the fake's prompts holding no budget, buyer or other branch's data (T8, T68, its received calls read); a registration outside the matches or a price the shop never gave invalid; a validity past the request's expiry not proposed; the above-budget and below-budget drafts answered alike (T8).
- **The privacy matrix and the scanner:** every operation, every role, the states that matter, the world's shop sessions (another staff member's, another branch's); the scanner's whitelists for ProductSelectionGuidance and OfferGuidance.

## 7. After it

- `ai_merchant_guidance` stays off on `dev` until the founder turns it on in S14, with their own yes, once the app lane says M07 and M06 are ready to try; never asked before.
- Slice 6, Studio's AI, on migration 0043.

## 8. Part 1's review

A fresh subagent reviewed part 1 before its first push: 1 must-fix, 5 should-fix and 6 nits, no leak found. Each was fixed on this branch:

- **Must:** the shop's policy was asked once, before the session's lock, so a grant revoked while a tap or a message waited for the lock still wrote. Now each mode's `SessionPolicy` (`services/api/src/guidance-messages.ts`) is asked first (`first`, with no lock, for a replay and the early refusal) and again after the session's `FOR UPDATE` (`locked`, the grants held `FOR SHARE`), in every write: the tap, the message's lease and its apply, the discard, the recording's URL, its lease and its settle (`services/api/src/voice.ts` `VoicePlace.policy`). The buyer's `locked` is `app.call`, as before. Tests: `tests/src/requests/product-guidance.test.ts`'s describe "the shop's policy, before and after the locks (T20, T54)"; swapping the shop's `locked` for `app.call` makes its first test fail (201 for 404), then restored.
- **Should 1:** a brand the model named that the words don't name and the filters don't hold is heard `inferred`, waiting for a tap, as the category already was (`services/api/src/product-guidance.ts` `asHeard`, the brands the words name read with the context).
- **Should 2:** the fake transcript's sentinel reaches the shops' transcription alone (`alsoTo`), and the privacy world plants a transcribed shop recording with a sentinel of its own (`tests/src/privacy/world.ts` `plantShopGuidance`).
- **Should 3:** the trigger test also refuses a session's lead moved to another revision or another request (`tests/src/db/ai-sessions.test.ts`).
- **Should 4:** tests for a committed key's replay after the grant's revocation (NOT_FOUND) or a move to cashier (FORBIDDEN), a session whose messages are spent, the same key with other words, one limit shared with the buyer's sessions (FQ100), and the brand and condition a recording gives waiting (T70).
- **Should 5:** the buyer's six guidance operations and `createIntent` answer a shop's session or recording NOT_FOUND, as rows of the privacy matrix (T66).
- **Nits:** a duplicated comment; `removeMerchants` locks `app.ai_session` before removing a branch's sessions; 0042's check renamed `ai_session_terms_by_mode` (0038's trigger has the old name); the voice note above (section 3) says `ai_voice` alone decides, as for the buyer; a comment that a shop's session never completes; section 2 cites ai §3.1.

One matrix state is left out on purpose: `createProductSelectionGuidance` with a category not offered answers NOT_FOUND naming `category_id`, a body id, which a 404 cell can't be when the route has a path id (the matrix compares it with a guessed branch's answer, which names none). `product-guidance.test.ts` "refuses a category not offered, and the workflow switched off" covers it.

## 9. Part 2's review

A fresh subagent reviewed part 2 before its first push: 1 must-fix, 4 should-fix and 11 nits, no leak found, the lock orders and the refusal order matching T24 and the contract. Each was fixed on this branch:

- **Must:** the shared pipeline embedded every message's words, the offer's too, whose context searches nothing: a call the task doesn't need (T68). `MessageMode.embeds` (`services/api/src/guidance-messages.ts`) is true for the buyer's and Mes produits' modes and false for the offer's, which then sends the words to no embedding model. Test: `tests/src/requests/offer-guidance.test.ts` "proposes no validity past the request's expiry, and sends the words to no embedding model".
- **Should 1:** the validator took any digit group of a grouped amount as said ("145 000" holding 145 and 0), so a warranty of 0 the shop never stated could pass. The offer's validator reads `wholeNumbersIn`. Tests: `services/api/src/ai/offer-words.test.ts`.
- **Should 2:** a tap or a message could succeed on a lead with no match left (a registration paused between the predicate and the matches). `heldLead` asks `leadMatches` again, NOT_FOUND on none, for a session made, a tap and a message's answer.
- **Should 3:** the matrix's writes gained the lead lost, the rival's session at the place's branch and a Mes produits session on the offer's routes (`offerElsewhere`), the message the rival's 201, and the discard a session expired and one on a left revision.
- **Should 4:** flow tests for an answer naming a price or a registration the shop never gave (repaired once, then the form, the draft as it was), a model failure (AI_UNAVAILABLE, nothing kept under the key), a validity past the request's expiry not proposed, and no model call for a lead lost.
- **Nits:** the merge reads the clock the pipeline read after the locks (`MessageMode.merge`'s `now`); one `OFFER_TOTAL_MAX` (`ai/offer.ts`, imported by `offers.ts`); this plan's step order; the matches in the lead's order; their titles from the published version, not the search index; `applyWords`' docstring; the tap's geography lock here; a long comment line; `offerContextOf`'s docstring names the alternative flag. Left as they are: `standing` read twice when the request is held (once unlocked, once after the lock, as `createOffer`'s policy does), and a session's turn taken before an ended lead answers STATE_CONFLICT, as in the sibling modes.

