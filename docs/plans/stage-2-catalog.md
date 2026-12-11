# Stage 2, api lane: the catalog's identity, in three PRs (`api/st2-catalog`, `api/st2-catalog-entries`, `api/st2-catalog-search`)

Written on 11 December 2026 by the api thread, after the founder approved ADR-044 by decision card (16:19 UTC): catalog v2 grows from Stage 1's tables. It's slice 2b of `docs/plans/stage-2-api.md` (section 4.1). Stage 2's contract (PRs #90, #92, #95, #96) holds its 24 operations, planned in `services/api/src/routes.ts` (`SLICE_2B`); the web lane builds Studio's catalog on the mock (PRs #93 and #97) and waits for these routes on `dev`.

The slice grows past one PR, so it splits as Stage 1's slices 5 to 7 did, its migrations moving later slices' numbers up by two (2p takes 0017, 2c 0018, 2d 0019, 3 0020, 4 0021, 5 0022, 6 0023, 7 0024, 8 0025):

| Part | Branch | Operations | Migration |
|---|---|---|---|
| 1 | `api/st2-catalog` | Categories and their schemas: `listStudioCategories`, `createStudioCategory`, `getStudioCategory`, `saveCategorySchemaDraft`, `publishCategorySchema`, and the public `getCategorySchema` (6) | 0014 |
| 2 | `api/st2-catalog-entries` | Families and variants in versions: `listStudioCatalog`, `getStudioCatalogEntry`, `createCatalogFamily`, `createCatalogVariant`, `saveCatalogVersion`, `previewCatalogPublish`, `publishCatalogEntry`, `discardCatalogDraft`, `previewCatalogArchive`, `archiveCatalogEntry`, and the public `getCatalogEntry` (11); Stage 1's catalog reads and writes on published versions; the backfill of Stage 1's entries | 0015 |
| 3 | `api/st2-catalog-search` | Shop types and search: `listStudioShopTypes`, `createShopType`, `updateShopType`, `previewShopType`, `listShopTypes`, `searchCatalog`, `listCatalogBrands` (7); ADR-041; `dev`'s synthetic catalog by `ops seed` | 0016 |

Each part goes through `CLAUDE.md`'s loop on its own: the tests first, a fresh review, `ci` green, the founder's card at its head, the merge, then the app and web lanes told what's live.

## 1. Part 1: categories and their schemas (`api/st2-catalog`)

### 1.1 What it builds

- **Migration 0014** (`db/migrations/0014_category_schemas.sql`), expansions only (T59):
    - `app.category` gains `depth` (1 for a top category, its parent's plus one below; at most 3) and `version` (1 when made, one more at each schema save or publication: the version `If-Match` names). The existing rows get their depth from their parents, then the column is required and the migration checks that every row has one. A trigger sets a new row's depth from its parent's, so the seed and the tests insert categories as they did; a parent three deep is refused (the journal's follow-up from PR #42's reviews).
    - A category keeps its id, its parent, its depth and its creation time, and its version never goes back (a trigger). Its name and `active` may still change: no route changes either yet, and the tests close a category by `active`.
    - Two siblings never share a name folded as the API folds text (`app.fold`, migration 0013): "Téléviseurs" and "televiseurs" under one parent are one name. A unique index decides, so two Studio operators creating the same category at once get one category and one refusal.
    - `app.category_schema`: a category's attribute schema in numbered versions (spec §26 names it; cat §3.1: "Version schema changes"): its attributes (the contract's `CatalogAttribute` list, at most 40, keys unique; a check), its state (`draft` or `published`), when and by whom it was saved and published. A version is born a draft, numbered one more than the category's last; one draft per category at most; a draft changes only by being saved again or published; a published version never changes; none is ever deleted (a trigger). The operator has no foreign key, as in the geography's history: the record outlives the account.
    - The audit trail takes `category.create`, `category_schema.save` and `category_schema.publish` on a `category`, each with an optional reason (only publishing takes one: the contract's bodies); the outbox takes `category_schema.published` (ids and the number only), for the index and the eligibility rechecks of later parts (T55).
- **The routes** (`services/api/src/categories.ts`), Studio admin's (the contract's `studioRoles`; anyone else FORBIDDEN before anything is looked up, T7), but the last:
    - `listStudioCategories`: every category, parents before their children, then by name in French order; each with its published schema (the latest published version), its draft and its count of entries.
    - `createStudioCategory` (idempotent, T54): the receipt; the clock; the policy; the parent, if named (none: NOT_FOUND naming `parent_id`; three deep: INVALID_REQUEST naming `parent_id`); then the category, active at once as Stage 1's are (no route closes one yet), at version 1, with its empty draft schema, version 1, saved by the operator; a sibling with the same folded name writes nothing and answers INVALID_REQUEST naming `name`. 201 `StudioCategory`.
    - `getStudioCategory`: one category, as the list gives it; NOT_FOUND for none.
    - `saveCategorySchemaDraft` (`If-Match`, T54): the category locked; the clock; the policy; NOT_FOUND; no `If-Match`, INVALID_REQUEST naming `If-Match`; another version, VERSION_CONFLICT with `current_version`; then the attributes checked (below); then the draft saved, or made with the next number when there's none, the category's version raised, and the audit event. 200 `StudioCategory`.
    - `publishCategorySchema` (idempotent and `If-Match`): the receipt; the category locked; the clock; the policy; NOT_FOUND; `If-Match` as above; no draft, STATE_CONFLICT; a `draft_number` that isn't the draft's, INVALID_REQUEST naming `draft_number`; then the draft published, the category's version raised, the audit event with the reason, and the outbox event. 201 `StudioCategory`, the new schema published and no draft.
    - `getCategorySchema` (public): the category's latest published schema; NOT_FOUND for a category that isn't offered (closed, or under a closed parent or grandparent) or has none published. Never a draft.
- **Offered at three levels:** `app.category_offered` (a function in 0014) says a category and every ancestor are active. `listCategories`, a buyer's interests (`services/api/src/me.ts`), a shop's declared categories (`pro.ts`), a proposal's category (`catalog.ts`) and the public schema all ask it, where Stage 1 checked one parent. `searchVariants`' category filter takes a category's children and grandchildren, as its parent's did.
- **The attributes' checks** (cat §3.1; the contract's `CategorySchemaDraft`): every key once; every choice's value once within its attribute; and a key any published version of the category holds keeps its type, its unit (for a number) and every value its choices ever had, so an entry or a request that followed an older version still means what it said ("a different meaning is a new key"). A key may be left out of a later version, and brought back only with its first meaning. Labels, `required`, `on_card`, the comparison and new choices may change. Anything else: INVALID_REQUEST naming `attributes`.
- **Entries' counts:** `StudioCategory.entries` counts Stage 1's products and their active variants in the category until part 2 counts published and draft entries.
- **The projections:** `studio` gains `StudioCategoryList`, `StudioCategory`, `CategorySchemaVersion` and the attributes; `everyone` gains `CategorySchema` and the attributes. A tagged union (`CatalogAttribute`: a choice, a number or a yes-or-no attribute) is projected by its member's own whitelist, chosen by its tag, as the leak scanner reads it (`ChoiceAttribute`, `NumberAttribute`, `BooleanAttribute`); an unknown tag throws. A unit test checks the API's unions against the contract's discriminators.
- **The contract's descriptions** say the two refusals the checks add: a sibling's folded name (`createStudioCategory`), and a published key's unit and every published version (`saveCategorySchemaDraft`). Descriptions only; no shape changes.

### 1.2 Tests first

- **Database** (`tests/src/db/category-schemas.test.ts`): depth 1 to 3 from the parent, a fourth level refused; the parent, depth and creation time kept, the version never lowered; the seed's categories at depth 1 after the backfill; folded sibling names refused, the same name under two parents allowed, top categories compared too; a schema version born a draft with the next number, one draft per category, a published version unchanged and undeleted (update, delete, truncate refused), a draft saved and published, publishing naming its time and operator; the attributes' check (not a list, 41 items, a bad key, a key twice, an unknown type); the new audit actions without a reason; the new outbox event.
- **Routes** (`tests/src/catalog/categories.test.ts`), against Postgres as Studio admin, support and finance, a signed-in buyer and a guest:
    - create: three levels, a fourth INVALID_REQUEST `parent_id`, an unknown parent NOT_FOUND `parent_id`, a folded duplicate INVALID_REQUEST `name`, the same key and body replayed byte for byte, the key with another body IDEMPOTENCY_MISMATCH; the new category in `listCategories` at once, with an empty draft numbered 1; its audit row;
    - list and read: parents first, then by name; the published schema and the draft; the entries' counts; NOT_FOUND for an unknown id;
    - save: no `If-Match`, a stale one (VERSION_CONFLICT with `current_version`); a key twice, a value twice; a published key's type, unit or a choice's value changed, a removed key brought back as another type; a new choice, a new label and `required` changed accepted; saved twice, the same draft number and the version raised each time;
    - publish: STATE_CONFLICT without a draft; VERSION_CONFLICT when the draft was saved since it was read; INVALID_REQUEST `draft_number`; published, then never changed (the next save makes the next number); the receipt replayed; the audit with its reason and the outbox event;
    - the public read: NOT_FOUND before any publication, for a closed category and under a closed parent; the latest published version after two; the draft's labels in no answer of it.
- **Privacy matrix:** the six operations' rows (`tests/src/privacy/matrix.ts`, `world.ts`): only Studio admin reaches the five Studio ones; everyone reads `getCategorySchema`; the world plants a sentinel in a draft attribute's label and in a published one's, and the scanner finds the draft's only in Studio admin's answers. The scanner's whitelists copy the API's.
- **Unit:** the projection of a tagged union, an unknown tag refused, the API's unions agreeing with the contract's discriminators (`services/api/src/authz/projections.test.ts`); the attributes' checks as a pure function (`services/api/src/category-schema.test.ts`); `services/api/src/app.test.ts`'s built-or-planned check with the six moved from `SLICE_2B` to the handlers.

### 1.3 Decisions and risks

- **Locks:** each command locks one category row, after its receipt and before the clock (T1, T54), and no other row: T24's order (ADR-042) isn't touched. Creating relies on the unique index, not a lock.
- **A new category is offered at once,** to buyers' interests and shops' declared categories, as Stage 1's are: Studio has no switch for a category, and the contract's `StudioCategory` has no state. If the founder wants a category held back until it has a schema or entries, that's a later operation.
- **A published key's unit is kept** beside the contract's type and values: "43" in pouces isn't "43" in centimetres. A reading of the contract's "a different meaning is a new key", said in its description.
- **The backfill of Stage 1's catalog moves to part 2** (migration 0015), with the entries it serves: each category Stage 1's variants use gets schema version 1 there. No operator saved those versions, and the contract's `saved_by` is required, so part 2 makes `saved_by` optional on `CategorySchemaVersion` and `StudioCatalogVersion`, absent only on what the migration made, and tells the web lane at its opening.
- **Test cleanup:** `tests/src/geography/places.ts` removes the categories it made and their schema versions, with the kept triggers disabled for the cleanup only, as `removeCatalog` does for Stage 1's rows.

### 1.4 Not in this part

Families, variants and their versions; aliases; shop types; search; photographs (slice 2p); ADR-041; `dev`'s synthetic catalog. A category's rename, move, closing or deletion: no contract operation asks for one.

## 2. Part 2: families and variants in versions (`api/st2-catalog-entries`)

Its own plan section is written at its start, from `docs/plans/stage-2-api.md` section 4.1. What it holds:

- **Migration 0015:** the entries' identity beside Stage 1's rows (a family is an `app.product`, a variant an `app.variant`, ADR-044); `catalog_version` (an entry's versions: draft, review, published), with a draft living there alone until its first publication makes the product or variant row; `catalog_alias`; `app.product`'s archive (`product_kept` replaced by a trigger that keeps the name and category and lets only the archive change, as 0011 replaced `app.keep_variant`); and the backfill: schema version 1 for each category Stage 1's variants use, from their spec keys, every attribute optional; Stage 1's active variants and their products published as version 1; merged and archived ones archived, keeping `status`, `merged_into` and every reference.
- **The rules,** tested first: T64 and CAT-07 (a materially different model, pack or specification is a new entry; a variant's `equivalence_key` never changes); cat §8.2 (a new version may state an attribute the entry left unstated, never change one it stated); FQ53 (a variant is exact, or generic stating every attribute its category requires); publishing's checks (a valid schema version, the required attributes, an image or `dev`'s placeholder, FQ56, no probable duplicate by exact attributes); CAT-10's stale version (VERSION_CONFLICT) and archived entry; `previewCatalogArchive` counts only (T8); Stage 1's `searchVariants`, `getVariant`, `recordStockMovement` and `proposeVariant` on published current versions only.
- **Locks:** its plan lists them; if it needs one T24 doesn't name (a family, or the category under an entry), it asks for an ADR first (ADR-042's consequences).
- **ADR-041** (the search index's scope and the text folding, `unaccent` or `app.fold`) is written and asked at part 2's opening, so the founder's answer is in before part 3 builds the search.

## 3. Part 3: shop types and search (`api/st2-catalog-search`)

- **Migration 0016:** `shop_type` with its categories and families (navigation only, never access, T65); the search index of ADR-041 (exact identifiers, then aliases, then French full-text over published current versions only).
- **The rules:** search proposes and decides nothing (T65); it holds no registration, price or stock (counts come with slice 2c); never a draft, a submission, a request, an offer or a shop (FQ52); it logs no query text (T68).
- **`dev`'s synthetic catalog** for the specs' fixtures' categories (FQ20, FQ56: televisions including cat §8.2's three, phones, refrigerators, rice, oil, cement, and a few shop types), applied by `ops seed` under a `dev` claim through the coordinator.

## 4. What the reviews added

Written when each part's review is in.
