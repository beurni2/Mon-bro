# The AI and catalog refinements, revision 1

Written on 10 December 2026, in the founder's chat, from his two specifications of that day, for the threads that apply them. It was written against `main` at `da008d7` (PR #81), with Stage 2 planned and its requests, dispatch, offers and search not yet built.

**Its status:**
- **Proposed until the founder approves the PR that brings it in.** The two specifications are his decisions where they say so: cat §16.1's "Confirmed direction", AI-01 to AI-08, and the rules they state without "proposed".
- **Their proposals** (cat §16.2; ai §19.2; every "proposed" in either) stand as the defaults of the questions in section 5.4 until he answers.
- **Numbers:** the coordinator reserved FQ51 to FQ68 and ADR-043 to ADR-050 for this work on 10 December 2026 (`docs/MILESTONES.md`, "Numbers"). The pack's placeholders were replaced in the rulebook PR (`claude/ai-catalog-r1-rulebook`): ADR-a to ADR-h are ADR-043 to ADR-050 in order, and Q-a to Q-r are FQ51 to FQ68 in order. `docs/INVARIANTS.md` ended at T63, so T64 to T73 keep their numbers.

- **The rulebook as merged wins over section 5's drafts.** The rulebook PR's independent and privacy reviews tightened several rules (T8, T12, T46, T64, T65, T67, T68, T70, T71, FQ59's default, the privacy matrix's roles); where section 5 here reads differently, `docs/INVARIANTS.md`, `docs/QUESTIONS.md` and `docs/TECH-DESIGN.md` are right.

## 1. What arrived and where it goes

| The founder's file | In the repository |
|---|---|
| `Mon_Bro_AI_Shopping_Intelligence_Implementation_Spec_V1_1.pdf` (20 pages, canonical) and `.docx` | The PDF in `docs/reference/ai-catalog-v1/`, as delivered; edition `docs/mon-bro-ai-shopping-spec-v1.1.md`. Cite it as "ai §7.2", by requirement ("AI-04") or by page ("ai p8") |
| `Mon_Bro_Catalog_AI_Implementation_Spec_V1.pdf` (16 pages, canonical) and `.docx`, titled "Founder-managed product catalog & AI integration" | The PDF in `docs/reference/ai-catalog-v1/`; edition `docs/mon-bro-catalog-ai-spec-v1.md`. Cite it as "cat §8.1", by test ("CAT-03") or by page ("cat p8") |

- **The Word files stay with the founder,** as for the V1 bundle. All four files' hashes are in `docs/reference/MANIFEST-ai-catalog-v1.sha256`.
- **The editions:**
    - converted from the Word files with pandoc and checked against the PDFs word for word, apart from Markdown's escapes and line-break hyphens;
    - only two changes: code samples became code blocks, and one-cell callout boxes became quotes;
    - `docs/reference/README.md` gains appendix A's section, with the hashes, the check and how the editions were made.
- **Numbering:** the AI spec's section N starts on its page N + 1 (ai §7 is p8). The catalog spec's section N is on page N.
- **What the specs are:**
    - They're refinements, not new features. The AI spec: "No new marketplace feature is introduced". The catalog spec "does not replace the marketplace's payment, geographic or brand specifications".
    - Both supersede an earlier "AI Shopping Intelligence V1.0" that never reached this repository. Its supersession map (cat §14.1) needs no action here.

## 2. How the sources rank now (ADR-043, amending ADR-017)

1. A later explicit decision of the founder's beats everything.
2. **The two December 10 specifications** beat the build and UI/UX specs on what they explicitly decide:
    - the catalog's identity model and its photographs;
    - merchants' product registration and missing-product submissions;
    - who may see and answer demand;
    - the isolation of the three features;
    - AI guidance, voice search and their models;
    - Founder Studio's catalog and AI modules.
3. **Within the pair:**
    - The catalog spec governs catalog identity, photos, registration, submissions and eligibility.
    - The AI spec governs guidance, sessions, prompts, voice, models and AI operations.
    - They were read side by side on 10 December 2026 and agree where they overlap.
4. **The build spec still governs everything else** (behaviour, money, stock, reservations, campaigns, refunds, the data model and the API's other contracts). The UI/UX spec governs screens and copy, and the brand guide the brand (ADR-017).
5. **The new specs' "proposed" items** are defaults (section 5.4).

The specs' illustrative routes, tables and payloads are proposals: "adapt to existing repository conventions" (ai §13; cat §11, §12). The repository's contract, tables and names stay its own.

## 3. What the specs decide

### 3.1 The catalog and its photos (cat §2 to §6; ai §6.1; AI-03)

- **Studio publishes the catalog.**
    - The founder publishes generic families ("Smart TV 43 pouces") and exact saleable variants (brand, model, configuration, distinguishing attributes) in versions, with approved images, normalized attributes, aliases and shop-type associations.
    - Draft → review → published → archived. A materially different model, pack or specification is a new identity, never an overwrite (cat §2.3).
    - AI never creates an identity or a compatibility relation (cat §2.1).
- **Shop types** curate which families a merchant browses, and never grant access (cat §2.1, §11).
- **Generic saleable entries:** only for unbranded goods with a precise attribute set (local millet, 50 kg, a defined grade). A broad family is never proof of selling a branded model (cat §2.2, proposed).
- **Official photographs** (cat §4):
    - Studio approves each image, with its rights basis recorded, labelled exact or representative.
    - The pipeline: square, sanitized, metadata removed, with 160, 320, 640 and 1200 px derivatives (proposed).
    - Shops' and buyers' uploads stay private evidence, except an offer's actual-item photos, shown apart.
- **Mes produits** (cat §5):
    - A branch explicitly registers the variants it sells, in their condition. Nothing is registered by default, and no price or stock is required at registration.
    - Its availability is available, unknown or unavailable.
    - A registration can be paused or removed, and copied to another branch only after that branch's own review.
- **Missing products** (cat §6, proposed):
    - A merchant's or a buyer's submission is private: draft, pending, needs information, approved, merged, rejected or withdrawn.
    - A merchant's carries an explicit "register at this branch if approved as described" consent. On approval, it registers once, if identity, condition, branch and consent still hold.
    - A pending product unlocks nothing.

### 3.2 Who sees demand (cat §8; ai §6.3, §7.2, §8.2, §9.3; AI-04)

```text
eligible(branch, demand) =
  approvedMerchant(branch) AND activeBranch(branch)
  AND branch.zone IN demand.acceptedZones AND demand.isOpen
  AND exists(active registration r at branch:
        r.catalogVersionIsEligible AND productIdentityCompatible(r, demand)
        AND allMandatoryAttributesSatisfied(r, demand)
        AND conditionCompatible(r, demand) AND r.availability != "unavailable")
```

- **There is no category-only fallback.** It replaces spec §4's "Route once per eligible category/branch pair" and §5's "category-matched lead". It also replaces Stage 2's planned dispatch to "a branch in one of the request's zones that sells its category" (`docs/plans/stage-2-api.md`, slice 3).
- **Where it runs:** at notification, list, search, detail, offer draft and submission, and again on any change of registration, zone, demand or catalog version (cat §8.3).
- **Unknown stock** may see the request but must be confirmed before an offer.
- **Buying Plans:** the predicate is evaluated per active, uncommitted participant. Distinct eligible participants are counted, never summed zones (cat §8.1; ai §9.3).
- **Demander le prix** notifies only eligible registered branches (ai §8.2).

### 3.3 Three isolated features (ai §1.2, §3, §3.2, §7.2, §8.2, §14.2; cat §7.1; AI-02)

- **Separate state.** Trouve-moi ça, Le Prix du Jour and Les bons plans keep their own results, drafts, sessions, current budget, temporary zones, clarification history and notifications. Only the published catalog, the language and the permanent zones are shared.
- **No cross-feature suggestions.** None recommends, matches, redirects or notifies from another's intent: "Buyer asks for group buying → Stay in selected feature".
- **Home's search entry belongs to Trouve-moi ça** (ai §7.1).
- **Opening Les bons plans costs no inference** (ai §3.1).

### 3.4 AI guidance (ai §2, §4, §5, §12, §13, §15; cat §7; AI-01, AI-05 to AI-08)

- **The path:** text or voice → an editable transcript → a session bound by the server to one mode → interpretation → category schema and catalog candidates → clarification → review → scoped matching or a draft → the person's explicit action on the feature's existing endpoint.
- **Sessions:**
    - states created, understanding, awaiting clarification, ready for review, retrieving matches and completed; then discarded, expired or failed (ai §4.1);
    - message ids reserved atomically, stale versions refused, and responses discarded after navigation (ai §4.1, §13.1).
- **Structured requirements** (ai §5.1):
    - each requirement names a catalog attribute and is required, preferred or unknown, with a source: explicit, confirmed, inferred or default;
    - inferred values stay unconfirmed, a confirmed value is never silently overwritten, and budget and desired price are distinct whole F CFA values.
- **Outputs:**
    - the model returns structured JSON that the server validates (schema, mode allowlist, ids, ranges);
    - the UI renders only approved native components and French templates, never model text;
    - one controlled repair, then the manual form (ai §12.2).
- **Models:** one language, one embedding and one cloud speech model in production. The candidates are on Cloudflare Workers AI:
    - Granite 4.0 H Micro (language);
    - EmbeddingGemma 2 at 768 dimensions (embedding);
    - Whisper Large V3 Turbo (cloud speech).

    All three were listed on Cloudflare's models page on 10 December 2026 (`granite-4.0-h-micro`, `embeddinggemma-2`, `whisper-large-v3-turbo`). Rates, structured output and terms are to be checked again before use (ai §2.2). Temperature 0 to 0.1, non-streaming, 256 output tokens to start.
- **Retrieval:** exact identifiers and aliases first, then full-text search, then pgvector cosine search over one vector per approved searchable catalog version. Prices, stock and registrations never re-embed. Scores stay internal (ai §6.2, §6.3; cat §7.2, §11.2).
- **No inference where a tap or arithmetic will do,** and no AI credits or quotas. Instead: abuse limits, kill switches, budget alerts at 50, 80 and 100 %, and manual fallback (ai §15; cat §13.2; AI-06).

### 3.5 Voice (ai §11, §16.1)

- **Recognition:** on-device only where the device proves support. Otherwise a cloud transcription with Whisper, after disclosure and consent.
- **Recordings:** typically 5 to 20 seconds, 30 at most (proposed). Deleted after processing, and within 24 hours after a failure (proposed).
- **The transcript** is editable, and price, quantity, units, brand and reference are confirmed before use.
- **French first.** Mooré, Dioula, Fulfulde and code-switching stay research topics.
- **Speech-to-text only:** no assistant and no spoken answers.

### 3.6 Founder Studio (cat §3; ai §17)

- **The catalog modules:** categories and their attribute schemas, shop types, families and variants, the photo library with approval and rights, CSV import with a dry run, the proposals queue, indexing and history, and searches without results (aggregated, privacy-safe).
- **The AI modules:** usage, cost and quality by mode, one model per role with versioned prompts, local vocabulary ("ventilo", "frigo"; "portable" to clarify), policy events, regression samples, kill switches and budgets.

### 3.7 What doesn't change

These stay under the build spec and the invariants (ai §1.3; cat §10.3, §16.1):
- private offers and the private budget;
- zones, with per-request additions and participants' own collection zones;
- free interest in a Plan d'achat against the confirmed mobile-money commitment of a Plan d'offre;
- stock, reservations, pickup, closing, amounts, refunds, settlement and disputes;
- the brand.

## 4. Conflicts with the master specs and the rulebook

| Source as it stands | The new rule | Effect | Decided by |
|---|---|---|---|
| Spec §4 "Route once per eligible category/branch pair"; §5 "category-matched lead"; Stage 2's planned dispatch by category; `app.merchant_category` | Registered, compatible products only (section 3.2) | Stage 2's dispatch is rewritten before it's built; `merchant_category` stays as a shop's declared scope and never gates demand | The specs (AI-04, cat §16.1) |
| Spec §4 composer: "category, description" | A catalog family or variant plus structured requirements; the buyer's description and photos stay | A request can't be published without a catalog identity; an unlisted product becomes a private draft and a catalog suggestion | Specs (ai §7.2); the draft policy is proposed (FQ55) |
| Spec §5 "Presentation" and §28 `GET /intents/{id}/matches`: private offers, retail quotes and Plans d'offre together; A11; T28's campaign lines | A request's results are its private offers alone | A11's budget-against-campaign case no longer arises from a request; inside Les bons plans a strict maximum is checked against a plan's maximum payable amount (ai §10.2) | FQ51 (default: yes) |
| Spec §6 "Show an eligible campaign alongside a retail price" | Le Prix du Jour shows retail quotes alone | Removed | FQ51 |
| Spec §5 and Stage 3 "One opportunity identity across alerts, requests and Home" | Deduplication within one feature; no cross-feature suggestion | Kept inside each feature | FQ51 |
| Spec §23 and ux B05 "global search"; Stage 2 slice 7's results "a catalog entry or a shop in the buyer's zones" | Home's search belongs to Trouve-moi ça; no "public general-purpose merchant listings" (ai §1.2) | B05 returns catalog entries with official photos and an honest count of eligible branches; shops leave the results; storefronts stay reachable from offers and links | FQ52 (default: yes) |
| T50 and ADR-006 "Product photographs come from shops"; FQ19 | Studio-approved catalog photographs with rights; shops' actual-item photos on offers | T50 amended, T71 new; fixtures need an image policy | Specs; FQ56 for the pilot's photos and `dev` |
| FQ14 default "both off" | AI guidance and voice in V1, with manual fallback | FQ14 answered by the specs | The specs (AI-01, AI-05) |
| FQ33 decided: accept, match or reject | "Needs information" state (cat §6.1, proposed) | FQ33 reopened as FQ54 | FQ54 (default: the spec's) |
| T61: Expo Go until Stage 5 | Native recognition needs a module Expo Go lacks; cloud recording works in Expo Go | Native voice waits for Stage 5's builds | ADR-049 |
| ADR-023 Postgres full-text search; ADR-041 (proposed in Stage 2's search slice) | pgvector for semantic retrieval, after exact, alias and full-text | A Supabase extension, `vector` | ADR-048 |
| T63 and section 11 of `docs/TECH-DESIGN.md`: AI extraction awaits approval | Cloudflare Workers AI as the candidate for all three roles | A new processor of buyers' and merchants' words and voice, outside Paris | FQ59 |
| ADR-003 and FQ22: data in Paris, counsel before real data | The AI spec: "Provider-side retention, processing location, contract … must be reviewed before launch" (ai §16.1) | No real person's text or voice reaches the provider before counsel's review | FQ59, FQ22 |

## 5. The rulebook changes

The applying thread writes these in one rulebook PR (section 9, step 1), in the documents' own style.

### 5.1 `CLAUDE.md`

- **"Sources of truth":**
    - add the two editions and `docs/reference/ai-catalog-v1/`, with their citation forms;
    - rewrite "How these rank" as section 2 above.
- **"What matters most":**
    - priority 1 (private means private) gains: AI never sees more than its task needs (T68), and only a registered product opens demand (T65);
    - priority 3 gains: the catalog names what is bought (T64).
- **"The rules easiest to break":** add three bullets:
    - **the eligibility predicate** (T65): one function, no category fallback, rechecked everywhere;
    - **the three scopes** (T66): no cross-feature result;
    - **the AI boundary** (T67, T68): validate, never render model text, no mutation from an AI route, no personal data to the model.
- **"Environment":** Cloudflare's API host joins the allowed hosts when Stage 2A starts (section 10).
- **"Repository layout":** `docs/reference/ai-catalog-v1/` and the two editions.

### 5.2 `docs/INVARIANTS.md`

**New, as a section "Catalog and AI" after "Buying plans" or at the end.**

- **T64. The catalog names what is bought.**
    - Every request and Plan d'achat names a published catalog family or exact variant, and every retail quote and Plan d'offre an exact variant or an approved generic saleable entry, each with its version. A buyer's text and photos describe it; they never replace it.
    - Only Studio publishes, versions, merges and archives identities. A materially different model, pack or specification is a new identity, never an overwrite.
    - A referenced catalog record is never deleted: it's archived, or merged with a mapping, an audit and a recheck (cat §11.1).
    - No model creates an identity, an alias or a compatibility relation.
    - A pending submission grants nothing and shows nowhere public.

    (cat §2, §6, §11.1; ai §6.1; AI-03; CAT-04, CAT-07)
- **T65. Only a registered, compatible product opens demand.**
    - A branch sees or acts on a request, a Demander le prix inquiry or a Plan d'achat opportunity only when cat §8.1's predicate holds.
    - Categories, shop types, pending or paused registrations, unverified attributes and similarity scores grant nothing. There is no category-only fallback.
    - **Where it's checked:** one function in the authorization module (T6), at notification, list, search, detail, offer draft and submission. It's checked again when a registration, zone, demand or catalog version changes.
    - An unauthorized id is NOT_FOUND like any other (T7). Retrieval only proposes candidates; the predicate decides.
    - A notification carries minimal content, and its deep link is authorized again when opened. A push preview never shows a request's details after eligibility changes (ai §14.2; cat §8.3).
    - An offer or commitment already made keeps its transactional access under the marketplace's existing rules, and that grants no new access (cat §8.3).

    (cat §7.2, §8, §11.2; ai §6.3, §7.2, §8.2, §9.3, §14.2; AI-04; CAT-01 to CAT-03)
- **T66. Three features, three scopes.**
    - **Kept apart:** Trouve-moi ça, Le Prix du Jour and Les bons plans keep their own results, drafts, sessions, budgets, temporary zones, clarification history and notifications.
    - **Shared:** only the published catalog, the language and the permanent zones.
    - **No cross-feature results.** None shows, matches, suggests or notifies anything of another from a buyer's intent. A request's results are its private offers; Le Prix du Jour shows retail quotes; plans appear only inside Les bons plans.
    - **Home's search starts Trouve-moi ça.**

    (ai §1.2, §3, §7.2, §8.2, §14.2; cat §7.1; AI-02; CAT-09; FQ51, FQ52)
- **T67. AI proposes; the server decides.**
    - **No commercial action.** AI routes work inside the mode the server binds to the route and the session. They can't publish, join, reserve, charge, refund, settle, move stock or change zones.
    - **Every output is a proposal:**
        - it's validated against the mode's allowlist, the category schema, ids, types and ranges before it's merged;
        - it's rendered only through approved native components and French templates, never as free text, links or commercial prose;
        - an invalid output gets one controlled repair, then the manual form.
    - **No silent changes.** A confirmed value is never silently overwritten, and an inferred one stays unconfirmed until the person confirms it.
    - **Computed, never inferred:** taps, sorting, prices, stock, memberships, counts, tiers and payments.
    - **No bypass.** No prompt, model setting, prompt editor or Studio role can bypass a feature, eligibility or payment rule (ai §16.2, §17).

    (ai §2.1, §3.1, §4, §5.1, §12, §16.2; AI-01, AI-07)
- **T68. AI sees only what its task needs.**
    - **Never:** no phone number, payment credential, identity document, competing offer or other person's data reaches a model.
    - **Budgets:** a buyer's budget appears only in that buyer's own session, and never in a merchant mode.
    - **Untrusted input:** descriptions, transcripts and catalog text are data. No instruction in them is followed, and no tool runs from them.
    - **Keys:** provider keys stay on the server, and the provider is reached only through its adapter.
    - **Caches and logs:** caches are scoped to the user and the session; logs keep sanitized measures, never raw audio.

    (ai §2.2, §15.1, §16, §17; cat §13.1; T8, T13, T63)
- **T69. One model per role, and AI can be switched off.**
    - **Models:** one language, one embedding and one cloud speech model in production. A new one replaces the old only after evaluation, and every call records the model and prompt versions.
    - **Off switches:** each inference workflow has a kill switch (S14) and budget alerts at 50, 80 and 100 %. Without AI, manual forms, catalog keyword search, ordinary plan lists and every transaction keep working.
    - **No quotas:** no AI credits or daily search quotas for legitimate use. Abuse is rate-limited.

    (ai §2.2, §15, §17; AI-05, AI-06)
- **T70. Voice is consented, editable speech-to-text.**
    - **Where it runs:** on-device recognition only where the device proves support; otherwise cloud transcription, after disclosure and consent.
    - **Recordings:** 30 seconds at most. Deleted after processing, and within 24 hours after a failure (FQ60).
    - **The transcript** is editable. Price, quantity, units, brand and reference are confirmed before use.
    - **Speech-to-text only:** no voice assistant, no spoken answers, no translation.

    (ai §1.2, §11, §16.1; AI-01, AI-05)
- **T71. Catalog photographs are approved, labelled and honest.**
    - **Public images:** catalog, plan, share and link surfaces show only Studio-approved images with a recorded rights basis, labelled exact or representative.
    - **Private evidence:** a shop's or buyer's upload stays private, except an offer's actual-item photos, shown apart and labelled.
    - **Not a guarantee:** an official photo never stands for the actual item's condition, stock or warranty.
    - **Never** scraped, generated or drawn (T50).

    (cat §4; AI-03; CAT-04, CAT-08)
- **T72. Commitments keep their snapshot.**
    - An offer, a retail quote, a reservation and a Plan d'offre with its payments keep the product version, name, attributes, condition and image reference agreed at confirmation.
    - A catalog edit, merge, archive or revoked image never changes an agreed identity, term, price or payment. A revoked image gives way to another approved one, or to the placeholder.

    (cat §4.3, §11.1; CAT-08, CAT-11)
- **T73. Proposals stay factual.**
    - Offer and plan proposal cards are uniform: the same fields in the same order, and no "Ce qu'il faut savoir", AI summary, preferred merchant, badge or subjective brand ranking.
    - Sorting is the buyer's, in receipt order by default (FQ61).
    - The lowest price shown is called that, never a nationwide lowest; its French words follow T47. A count says what it counts and comes from records.

    (ai §7.3, §8.3, §9.3, §10.2; AI-08)

**Amended:**
- **T28:** the campaign-matching lines apply inside Les bons plans; a request's results are its private offers (T66). Add: a strict maximum is checked against a plan's maximum payable amount, never its best tier (ai §10.2).
- **T50:** replace "Product photographs come from shops (ADR-006)" with "Catalog photographs are Studio-approved, with their rights recorded (T71); offer photographs of the actual item come from shops."
- **T61:** add "Native speech recognition needs a module that Expo Go doesn't include, so it comes with Stage 5's builds; cloud transcription works in Expo Go (ADR-049)."
- **T62:** add the AI spec's non-goals (ai §1.2): no open chatbot, universal cross-feature AI search, cross-feature recommendations, Mon panier, basket optimization, price history, public general-purpose merchant listings, AI image recognition, continuous voice conversation or spoken answers.
- **T63:** the AI provider joins the list waiting for approval (FQ59); no real person's text or voice reaches it before the founder's approval and counsel's review (FQ22).

### 5.3 `docs/DECISIONS.md` (proposed; numbers from the coordinator)

Each is written in the file's form: Context, Decision, Alternatives, Consequences and Links.

- **ADR-043 · The December 10 specifications as sources, and how the five rank** (amends ADR-017): section 2.
- **ADR-044 · Catalog v2 on Stage 1's catalog.**
    - **Kept and reused:** `app.product` is the family and `app.variant` the exact or generic saleable entry, keeping its equivalence key as the comparison identity.
    - **New, as expansions only (T59):**
        - category attribute schemas, versioned (spec §26 already lists them);
        - aliases, and shop types with their categories;
        - immutable versions of a variant's searchable content and image;
        - approved catalog media with rights;
        - branch registrations (branch, variant, condition; active; availability; confirmed at);
        - submissions that extend `app.catalog_proposal` with consent, "needs information", withdrawal and buyers' suggestions.
    - **`app.merchant_category`** stays as the shop's declared scope, shown and verified, and never gates demand.
    - **There's no `prod` yet** (`docs/TECH-DESIGN.md` section 8: `monbro-prod` is made at Gate D), so cat §14.2's migration applies only to `dev`, which is reseeded.
- **ADR-045 · The eligibility predicate in the authorization module.**
    - It replaces Stage 2's planned category dispatch.
    - One SQL function and its TypeScript caller, used by dispatch, Demandes, notifications, search, detail and offer routes.
    - Its privacy-matrix roles are listed in section 6.1.
- **ADR-046 · Catalog photographs as approved public derivatives** in ADR-010's public bucket:
    - paths versioned per image version, with the originals kept private;
    - made by the worker after type, size and malware checks and metadata stripping;
    - a revoked image is unpublished at once (T71, T72).
- **ADR-047 · The AI module inside the API.**
    - Orchestrator, sessions, validation, prompts, cache and telemetry live in `services/api`; indexing and cleanup jobs in the worker (ADR-024).
    - One provider adapter per role, with a fake adapter for every test. There's no separate AI deployable: ai §2.1's "services" are modules.
    - Cloudflare Workers AI's REST API is called from the API alone, once approved (FQ59).
- **ADR-048 · pgvector for catalog embeddings,** after exact, alias and full-text retrieval (amends ADR-023, and ADR-041 when it's written):
    - Supabase's `vector` extension, with 768-dimension vectors keyed by model and searchable hash;
    - thresholds calibrated on real queries;
    - embeddings never decide access (T65).
- **ADR-049 · Voice in two steps:**
    - cloud transcription through the API from Stage 2A, recorded with `expo-audio`, which Expo Go includes (Expo's documentation, read on 10 December 2026);
    - on-device recognition through a native module from Stage 5's builds (T61), used only where the device reports on-device support.
- **ADR-050 · The stages re-planned** (amends ADR-019; section 5.6): catalog v2 and the predicate join Stage 2; AI guidance and cloud voice become Stage 2A, after Gate A; each feature's guidance comes in its own stage; the evaluation gate is in Stage 8.

### 5.4 `docs/QUESTIONS.md`

- **FQ14:** move to "Decided by the founder on 10 December 2026, by his two specifications": AI guidance and voice search in V1, with manual fallback (AI-01, AI-05).
- **FQ19:** reopened by FQ56.
- **FQ33:** reopened by FQ54. Its decided answer stands until he answers FQ54.
- **New questions, each with its default.** Each entry follows the file's form: the context, **Default:**, the other readings and "Needed by".
    - **Needed by:**
        - **the Stage 2 plans' revision:** FQ51, FQ52, FQ55, FQ64, FQ65 and FQ66;
        - **slices 2b and 2c:** FQ53 (both), FQ54 (2c and S02) and FQ56 (2b);
        - **slice 4, the offers:** FQ61;
        - **Stage 2A:** FQ59, FQ60, FQ63 and the harness part of FQ62;
        - **later stages:** FQ68 in Stage 3, FQ67 in Stage 6, and FQ57, FQ58 and FQ62's gate in Stage 8.
    - **The questions:**
        - **FQ51. Isolation and the master spec's cross-feature results.** Does T66 also remove the build spec's mixed results: a request listing retail quotes and Plans d'offre beside its offers (spec §5, §28; A11), an eligible campaign beside a retail price (spec §6), and one opportunity identity across features? **Default:** yes. Each feature shows its own records, A11's campaign case stays only inside Les bons plans, and deduplication works within one feature.
        - **FQ52. Home's search.** **Default:** B05 becomes Trouve-moi ça's entry (ai §7.1). Results are catalog entries with official photos and the honest count of eligible branches in the buyer's zones. Shops aren't results (ai §1.2); storefronts stay reachable from an offer, a pickup or a link.
        - **FQ53. Generic saleable entries.** **Default:** the spec's (cat §2.2, §16.2): a family/variant hierarchy, and generic saleable entries only with precise category attributes. No category-only or family-only registration.
        - **FQ54. Missing products** (reopens FQ33). **Default:** the spec's (cat §6.1, §6.2): Studio reviews before activation, with the states draft, pending, needs information, approved, merged, rejected and withdrawn. A merchant's explicit conditional consent registers the product once on approval, if everything still holds.
        - **FQ55. A buyer's unlisted product.** **Default:** the spec's (cat §6.3). A private draft and a catalog suggestion; nothing is published to category merchants. Once Studio approves an identity, the buyer reviews and publishes. A Plan d'achat may wait as a draft with a clean placeholder.
        - **FQ56. Catalog photographs, the pilot's and `dev`'s** (reopens FQ19). **Default:**
            - the spec's pipeline (cat §4.2);
            - the pilot's photographs come from the founder: his own pictures, or images he has permission to use, with the basis recorded;
            - on `dev`, synthetic entries carry the design system's labelled placeholder, approved as representative and marked synthetic, and `prod` refuses a placeholder on a published entry.
        - **FQ57. Bulk import.** **Default:** CSV with an image manifest, a dry run and duplicate review, built in Stage 8 before the pilot's seeding (cat §3.3).
        - **FQ58. The pilot's catalog depth.** **Default:** the spec's (cat §3.3, §16.2). Seed the pilot's high-demand families and variants in a few categories, then grow by merchants' submissions and Studio's "Recherches sans résultat". Read with FQ20.
        - **FQ59. The AI provider** (T63). **Default:**
            - *(Superseded in the rulebook PR: FQ59's default is "not approved"; the provider needs the founder's own yes, and only synthetic text and recordings reach it before counsel's review. `docs/QUESTIONS.md` is right.)* Cloudflare Workers AI is approved for evaluation on `dev` with synthetic or consented data;
            - a real person's text or voice reaches it only after counsel's review (FQ22) and a check of its retention, processing location and terms;
            - Founder Studio shows the model in use.
        - **FQ60. Voice limits.** **Default:** the spec's (ai §11.2, §16.1). 30 seconds per recording and no daily quota. Audio is deleted after processing and within 24 hours after a failure, and transcripts are kept only for their draft's or request's life.
        - **FQ61. Proposal cards' default order.** **Default:** receipt order, with the buyer's own sorts (ai §10.2; T28).
        - **FQ62. The evaluation dataset.** **Default:**
            - Claude Code writes the harness and the synthetic part of ai §18.1's 1,000 French cases;
            - the founder supplies consented real text and voice samples before Stage 8's release gate;
            - ai §18.1's targets are that gate.
        - **FQ63. The AI budget.** **Default:**
            - US$25 a month across `dev` and the pilot;
            - alerts at 50, 80 and 100 %, and at 100 % the inference switches off, leaving the manual fallback (ai §15.3);
            - the spec's own estimate is US$0.47 a month at 1,000 monthly users (ai §15.2).
        - **FQ64. Where the work lands.** **Default:** section 5.6 (ADR-050). Catalog v2 and the predicate before Gate A; Stage 2A after it.
        - **FQ65. Where the new states go.** **Default:** in existing families, with no new screen ids:
            - **M07:** Mes produits;
            - **S02:** the catalog editor, photos, import, shop types, schemas, vocabulary and indexing;
            - **S13:** AI usage, quality and searches without results;
            - **S14:** models, prompts, switches and budgets;
            - **B05 to B07:** Trouve-moi ça's guidance and voice;
            - **in their stages:** B10 to B12, B15, B16, B32 to B34, M08, M13 and M23.
        - **FQ66. The request's description.** **Default:** kept (spec §4). The catalog identity and requirements are added; shops read the buyer's description and photos as spec §4 says.
        - **FQ67. A Plan d'offre without a catalog identity or image.** **Default:** the spec's (cat §10.3). Its publication waits for Studio's approval.
        - **FQ68. Demander le prix for an unlisted product.** **Default:** the spec's (cat §6.3, §9.3). Le Prix du Jour needs a published comparable variant; no inquiry is made otherwise, and the buyer can suggest the product.

### 5.5 `docs/TECH-DESIGN.md`

- **Section 6, the API and the worker:**
    - the AI module (ADR-047): orchestrator, sessions, messages, validation, prompts and schemas, cache, adapters, telemetry;
    - the worker's jobs: embedding indexing through the outbox with stale-version checks, image derivatives, audio cleanup.
- **Section 7, data:** catalog v2's tables (ADR-044), the AI tables (ai §14: sessions, messages, cache, prompt versions, usage events, catalog embeddings, plan embeddings, quality events), and their retention.
- **Section 9, testing:**
    - a fake provider for every test;
    - the eligibility matrix (section 6.1), CAT-01 to CAT-11, and ai §18.2's regression suite;
    - the evaluation harness (ai §18.1), run by hand and in Stage 8's gate, never in `ci` against the live provider.
- **Section 11, third parties:** the AI provider waits for approval, with what it would see: buyers' and merchants' query text and short recordings, never identities, phones, payments or budgets outside the buyer's own session. Secrets go in Fly's: an account id and a token limited to Workers AI. Hosts: `api.cloudflare.com`, and `developers.cloudflare.com` for the documentation.
- **Section 12, performance:** ai §17.1's targets:
    - clarification under 150 ms;
    - a cached interpretation under 300 ms;
    - a fresh interpretation under 3 s at p95, and retrieval under 1 s;
    - a short cloud transcription under 5 s, and the first guidance under 5 s;
    - indexing within 60 s of approval.

    All measured on affordable Androids.
- **Section 13, the security checklist:** prompt injection, scoped retrieval, the mode allowlist, no mutation from AI routes, audio consent and cleanup, image rights and metadata.

### 5.6 `docs/MILESTONES.md` (ADR-050)

The order follows the catalog spec's delivery phases and the AI spec's build order (cat §14.3; ai §19.1): phases A to C (schema, Studio, media, onboarding, submissions, indexing and strict access) before any guidance, and security and audit from the first.

- **Stage 2 gains,** before its requests:
    - catalog v2 (identity, schemas, aliases, shop types, versions, approved photos);
    - Mes produits and submissions v2;
    - the predicate (section 6).

    Gate A gains CAT-01 to CAT-04 on `dev` (section 6.5).
- **Stage 2A, new, after Gate A:** AI guidance and cloud voice for Trouve-moi ça, with their Studio operations (section 7). There's no new gate: the founder tries each flow on `dev` as it lands, and Gate B's report carries Stage 2A's evaluation results.
- **Stage 3 gains:** Le Prix du Jour's guidance (variant identification), Demander le prix to eligible registered branches, and M08 from Mes produits. No campaign appears beside a quote.
- **Stage 5 gains:** on-device speech recognition on the store builds.
- **Stage 6 gains:**
    - a Plan d'offre from a registered product, with its approved image and an immutable snapshot (T72);
    - guided terms, with the deterministic checks of ai §10.1;
    - factual cards (T73) and plan explanation keys (ai §10.3).
- **Stage 7 gains:**
    - guided Plan d'achat creation with the similar-plans check (no automatic joining);
    - per-participant eligibility with distinct counts (ai §9.3);
    - plan embeddings inside Les bons plans, which never hold a member's private strict maximum (T8);
    - ai §18.2's fifth item: similar plans offered but never joined, overlapping zones counted once, pending and confirmed payments preventing a double commitment.
- **Stage 8 gains:**
    - the AI release gate: ai §18.1's targets on the evaluation set and the consented voice corpus;
    - bulk import, cost and feature controls, and the provider's terms and retention reviewed with counsel;
    - the pilot's catalog seeded with real photographs.

### 5.7 `docs/DESIGN-HANDOFF.md` and the inventory

- **`DESIGN-HANDOFF.md`** gains one rule: official catalog photographs show in frames as the labelled placeholder (exact or representative) until real approved images exist, and actual-item photos are drawn apart.
- **The inventory:** the lanes add their families' new states in their own PRs (section 9, step 3). The specs' screen lists are ai §19 and cat §15. A state absent from the UI/UX spec is `new` and goes in the next handoff.

### 5.8 `docs/LIMITATIONS.md`

- **Speech recognition:** on-device recognition needs a recent Android with its French language model downloaded. The community module `expo-speech-recognition`'s table, read on 10 December 2026, gives Android 13 and later. On iOS, it needs a device that reports `supportsOnDeviceRecognition`. Older phones use cloud transcription with consent (T70). Check against the platforms' documentation when Stage 5 builds it.
- **Expo Go** includes `expo-audio`, which records, but no speech-recognition module. `expo-speech-recognition` needs a development build (T61; FQ14 said so).

### 5.9 The journal's keys (a CI-configuration PR)

- **New audit-map keys:** `AI-01` to `AI-08`, `CAT-01` to `CAT-11`, `ai §N` and `cat §N`. `tools/ci/journal_check.py`'s `ROW_KEY` names none of them. (Corrected against the repository: it doesn't refuse such a row. `audit_rows` keys a row whose first cell matches no pattern by its whole first cell, so a row keyed `AI-04` alone is tracked today, but a first cell such as `ai §7.2 (Trouve-moi ça)` would be keyed by its whole text, and rewording it would read as a deleted row.)
- **The PR:** one CI-configuration PR (T58), under a freeze, adds the four keys to `ROW_KEY` and tests, with nothing else but the logs and the journal. Until it merges, new rows put the key alone in their first cell.

## 6. What changes in Stage 2 (now)

### 6.1 api (`docs/plans/stage-2-api.md`, revised by the api lane)

- **Slice 2, the contract:**
    - catalog v2's operations: Studio's family, variant, schema, alias, shop-type, photo and publish routes; Mes produits' batch registration with an idempotency key, pause, removal and availability; submissions with consent and their states; buyers' suggestions;
    - requests that name a catalog identity and structured requirements;
    - offers made from a registration;
    - B05's catalog search;
    - a request's matches as private offers alone (FQ51).
- **New slices before slice 3, catalog v2 (migration from 0014; the later ones move up), in two PRs:**
    - **2b, identity:** schemas, aliases, shop types, versions, approved media (ADR-046, with the worker's derivatives) and Studio's routes. `dev`'s seed: synthetic families and variants for the pilot's categories, with the labelled placeholder (FQ56).
    - **2c, registrations and the predicate:**
        - Mes produits and submissions v2 (FQ54);
        - the predicate (ADR-045), with the privacy matrix's new roles: `seller.category_only`, `seller.registration_pending`, `seller.registration_paused`, `seller.unavailable`, `seller.attribute_unknown`, `seller.wrong_condition` and `seller.wrong_zone`, each denied on list, detail, notification payload and offer;
        - `dev`'s seed of registrations for the Stage 2 shops.
- **Slice 3, requests:**
    - the catalog identity and structured requirements (required, preferred, unknown; explicit, confirmed, default) with condition, quantity, private budget and zones;
    - dispatch by the predicate, and a zone expansion re-evaluated by it (A02);
    - "no eligible branch" answered honestly;
    - no publishing without an identity (FQ55).
- **Slice 4, offers:**
    - an offer comes from an active registration at the branch, with stock confirmed (T22 to T24);
    - it snapshots the catalog version and approved image (T72), with actual-item photos apart (T71).
- **Slice 7, search:** B05 per FQ52, from exact, alias and full-text retrieval. Semantic retrieval comes in Stage 2A.
- **Tests:** CAT-01 to CAT-07, CAT-10 and CAT-11 (their deterministic parts), with fake clocks where timed, and ai §18.2's second, third (without reindexing) and sixth items, and the first item's Trouve-moi ça part (a request's results are its private offers alone); the item completes as each feature lands (Stages 3, 6 and 7).

### 6.2 app (`docs/plans/stage-2-app.md`, revised by the app lane)

- **M07 becomes Mes produits** (cat §5.2):
    - shop types ("Quel type de boutique avez-vous ?"), browsing and search, variant and condition, then the review ("Enregistrer mes produits");
    - the list with filters, pause and re-confirm;
    - « Mon produit n’est pas dans le catalogue » with consent, and the submission's states;
    - a retry under the same key.
- **B05 to B07, the composer, catalog first:**
    - search, then candidates with official photos, then the identity confirmed;
    - the category schema's attributes, with "Je ne sais pas" for a preference;
    - condition, quantity and budget, with "Ton budget reste privé.", then zones;
    - "Vérifie ta recherche" with the official image and the honest count;
    - no match leads to a suggestion and a private draft;
    - "Aucun produit correspondant n'a encore été trouvé dans tes zones." (ai §7.3).
- **M05 and M06:** the matched registered product shows; the offer starts from it, confirming stock, price and warranty.
- **Photos:** official and actual-item photos are labelled apart (T71).

### 6.3 web (`docs/plans/stage-2-web.md`, written or revised by the web lane; it wasn't on `main` at `da008d7`)

- **S02's new states:**
    - the catalog editor (families, variants, schemas, aliases, shop types, archive);
    - the photo library, with approval and rights;
    - the proposals queue with "needs information" and consent;
    - a mobile card preview before publishing (cat §3.2).
- Bulk import waits for Stage 8 (FQ57).

### 6.4 Handoff 3

- **The brief** (`docs/design/handoff-3/brief.md`) asks for B05, B06, B07, M05 and M06 frames that this changes, and lacks Mes produits and S02's new states.
- **Not sent yet:** the app lane revises it in its plan PR, and the founder sends the revised one.
- **Already sent:** the app lane writes a short follow-up handoff for the changed and new states, and builds the rest from handoff 3 as it is.

### 6.5 Gate A's evidence gains

Shown on `dev` and in the report:
- a shop registered for electronics only doesn't see Ben's television request, by list, detail or a guessed id (CAT-01, CAT-03);
- a branch that registered the 43″ Wi-Fi television in Ben's zone sees it, while a 32″, an unknown-Wi-Fi or a used-only registration doesn't (CAT-02, CAT-03);
- a pending submission grants nothing, and its approval with consent activates the registration once (CAT-04);
- the privacy matrix's new roles, all denied.

## 7. Stage 2A: AI guidance and voice for Trouve-moi ça (new, after Gate A)

From ai §19.1's order (steps 1, 3's semantic part, 4 and 5's cloud part), with its own plan, `docs/plans/stage-2a.md`.

- **api:**
    - the AI module (ADR-047): sessions and messages with versions and reserved message ids, mode-bound routes (ai §13: Trouve-moi ça's session, messages, transcription, requirement patches, discard), validation and the repair rule, prompt and schema versions, the scoped cache;
    - the Cloudflare adapter behind the fake;
    - embeddings with pgvector and indexing jobs (ADR-048), and hybrid retrieval;
    - usage and cost events, kill switches as feature switches, and budget alerts (FQ63);
    - cloud transcription: format, size and duration checks, consent, cleanup;
    - the evaluation harness and its synthetic Trouve-moi ça, vocabulary, ambiguity, numeric, registration and isolation cases (FQ62);
    - ai §18.2's fourth and seventh items, and the first item's guidance part (navigation during inference leaks no response);
    - ai §13.1's error codes, ai §16.2's input and concurrency limits and its audit of policy rejects and admin changes;
    - cat §13.3's measures, aggregated in S13: irrelevant-request reports from merchants and denied eligibility attempts beside coverage, unmatched searches and the submissions' backlog.
- **app:**
    - guided composing: processing, clarification, catalog photo choices, review, no match and the manual form;
    - voice in Expo Go through cloud transcription: permission, consent, recording, processing, the editable transcript, unclear speech, denial, retry and the switch to typing;
    - Mes produits' text and voice search (`merchant_product_selection`);
    - M06's guidance for a private offer: the shop's compatible registered products for the request, and a draft the merchant completes with stock, price and warranty (`merchant_private_offer`, ai §3).
- **web:**
    - S13: usage, cost, cache hits, latency and errors by mode, and searches without results;
    - S14: the model and prompt versions in use, kill switches and budgets;
    - S02: vocabulary and the index's status.
- **Needs from the founder:** FQ59's approval for `dev`; a Cloudflare account with a token limited to Workers AI, put in Fly's secrets under the names the plan gives; the two hosts added to the environment (section 10).

## 8. The later stages

| Stage | From the specs |
|---|---|
| 3 | Le Prix du Jour's guidance and variant identification (ai §8.1; cat §9.1); only variants Studio enabled for Le Prix du Jour compare (cat §9.3); Demander le prix to eligible registered branches (ai §8.2); M08 from Mes produits (ai §8.3; cat §9.2); no campaign beside a quote (FQ51); CAT-07 |
| 5 | On-device recognition with capability checks (ai §11.1; ADR-049); voice states on the store builds |
| 6 | Plan d'offre from a registered product, approved image, immutable snapshot (cat §10.2; T72); guided terms with ai §10.1's checks; factual cards and explanation keys (ai §10.2, §10.3); CAT-08, CAT-11 |
| 7 | Guided Plan d'achat with the similar-plans check (ai §9.1, §9.2; cat §10.1); per-participant eligibility and distinct counts (ai §9.3; cat §8.1); plan embeddings; share cards with approved images (cat §4.1) |
| 8 | The AI release gate (ai §18.1; FQ62) and the catalog's (cat §16.3): zero unauthorized access to demand and zero unapproved public images in the security tests, exact and representative labels checked with real shops and buyers, branch and zone permissions checked on reads and writes; bulk import (FQ57); unmet demand and cost controls (ai §17); provider terms and retention with counsel (FQ59; FQ22); the pilot's catalog and photographs (FQ56, FQ58); performance on affordable Androids (ai §17.1) |

## 9. The order of work

1. **The rulebook PR,** by a cross-lane thread the coordinator starts, as for ADR-037, under the coordinator's freeze, on `claude/ai-catalog-r1-rulebook` from `main`:
    - this pack's files (unzipped with `unzip -n`, which never overwrites);
    - `docs/reference/README.md`'s new section;
    - the changes in sections 5.1 to 5.8, with the placeholders replaced by reserved numbers;
    - the journal: an entry in `docs/journal/log/shared/`, `shared.md`'s state, and the hub's section 0 (0.4, 0.6, 0.7, 0.8).

    It gets one fresh review, the privacy and security review, and the founder's approval.
2. **The CI-configuration PR** of section 5.9, under a freeze, by the same thread or the api lane.
3. **Each lane's Stage 2 plan revision,** in parallel once step 1 has merged:
    - **api:** `stage-2-api.md` and the index `stage-2.md`;
    - **app:** `stage-2-app.md`, handoff 3's brief and its inventory rows;
    - **web:** `stage-2-web.md` and its inventory rows.
4. **The founder sends the revised handoff 3,** or the follow-up handoff.
5. **The build resumes** in the revised order:
    - work already in flight that this doesn't touch (the app lane's Lab room, CI checks) goes on;
    - nothing that depends on requests, dispatch, offers, search, M07 or handoff 3's changed frames merges before step 3.

## 10. What the founder provides, and when

| When | What |
|---|---|
| Now | His answers to FQ51, FQ52, FQ55 and FQ64 at least, or "defaults OK" for all of section 5.4; the pack attached to the cross-lane thread; handoff 3 held until step 3 |
| With the rulebook PR | His approval, which also decides FQ14 |
| Before Stage 2A | FQ59's approval for `dev`; a Cloudflare account and a token limited to Workers AI, in Fly's secrets under the names Stage 2A's plan gives; `api.cloudflare.com` and `developers.cloudflare.com` added to the Mon Bro environment's allowed hosts |
| Before the pilot | Real catalog photographs with their rights (FQ56); the pilot's categories, shop types and seed list (FQ58, FQ20); consented real samples (FQ62); counsel's review covering the AI provider (FQ22) |

## 11. How we know it's applied

The rulebook PR's review checks that:
- every numbered section of both specs maps to a row in sections 3 to 8 here;
- every new invariant has its audit rows (once section 5.9's keys exist);
- every question has a default;
- no placeholder is left.

Each later stage's plan cites the sections it builds.

## 12. Risks

- **Coverage decides whether Trouve-moi ça works at all.** A request reaches nobody unless its product is in the catalog and registered nearby. Seed deliberately (FQ58) and watch "Recherches sans résultat" and the submissions' backlog (cat §13.3).
- **Onboarding friction:** a shop sees no demand until it registers products. Shop types and fast selection matter (cat §5).
- **Photographs:** the pilot needs real, rights-cleared images for every seeded entry, which is the founder's work.
- **Scope:** Stage 2 grows by about two api slices, one or two app slices and one web slice, so Gate A moves later; Stage 2A adds a stage.
- **The provider:** processing outside Paris, retention and terms are unreviewed (FQ59). Quality in Burkina Faso French, and voice accuracy with local accents and noise, are unproven until the evaluation set and the voice corpus exist (ai §18.1).
- **Expo Go:** native voice waits for Stage 5. On older Androids, voice goes to the cloud with consent.
- **Defaults may change:** several defaults are the specs' proposals (section 5.4), and the founder can still change them.

## Appendix A: `docs/reference/README.md`'s new section

```markdown
## The AI and catalog specifications (`ai-catalog-v1/`)

`ai-catalog-v1/` holds the founder's two implementation specifications of 10 December 2026, received in his chat that day, as PDFs, the canonical editions:
- `Mon_Bro_AI_Shopping_Intelligence_Implementation_Spec_V1_1.pdf`, "AI Shopping Intelligence", V1.1 (20 pages);
- `Mon_Bro_Catalog_AI_Implementation_Spec_V1.pdf`, "Founder-managed product catalog & AI integration", V1.0 (16 pages).

The founder keeps their Word files. All four hashes are in `MANIFEST-ai-catalog-v1.sha256`. Check the PDFs with `(cd docs/reference/ai-catalog-v1 && sha256sum -c --ignore-missing ../MANIFEST-ai-catalog-v1.sha256)`.

| Edition | Made from | Checked |
|---|---|---|
| `docs/mon-bro-ai-shopping-spec-v1.1.md` | The Word file, by pandoc 3.1.3 (`-f docx+styles -t gfm --wrap=none`) with a filter that makes the "Code Sample" paragraphs code blocks and the one-cell callout tables quotes | On 10 December 2026: the same words as the PDF's text (5,255), apart from Markdown's escapes (`\$`, `\<`, `1\.`) and line-break hyphens; the PDF's running heads, footers and bullet glyphs aside |
| `docs/mon-bro-catalog-ai-spec-v1.md` | The same | On 10 December 2026: the same words as the PDF's text (4,827), on the same terms |

How they rank against the V1 sources: `CLAUDE.md`, "Sources of truth", and ADR-043 (`docs/plans/ai-catalog-r1.md`, section 2).
```
