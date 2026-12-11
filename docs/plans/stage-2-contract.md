# Stage 2, api slice 2: the contract

Branch `api/st2-contract`, from `main` at `d081633`. Lane: api. `docs/plans/stage-2-api.md` section 3; the index `docs/plans/stage-2.md`. The founder said to start Stage 2 on 11 December 2026 at 02:13 UTC, in the api thread.

## Goal

Every Stage 2 operation goes into the contract with the mock's examples before any route, so the app and web lanes build on the mock at once, as Stage 1's contract slice did (`docs/plans/stage-1-contract.md`).

No new dependency. TypeBox 1.4.8 and Prism 5.16.0, as `packages/contracts/package.json` pins them.

## Two PRs, the catalog first

`docs/plans/stage-2-api.md` puts about 90 operations in one PR, to be split if its review asks (R5). This slice splits from the start, so that each review reads one subject and the catalog's part reaches the other lanes first. That order is cat §14.3's, slices 2b to 2d, the web lane's slices 2 and 3 and the app lane's Mes produits.
- **Part 1, this branch (`api/st2-contract`): the catalog.** Studio's catalog and photographs (S02; served by slices 2b and 2p), the catalog's public reads, and Mes produits (M07; slice 2c): 33 operations.
- **Part 2 (`api/st2-contract-demand`, from `main` once part 1 merges):** requests, Demandes, offers, matches, threads, reservations, purchases, reviews, the storefront, support and Studio's S04 and S05 (slices 3 to 8), with the buyer's uploads.

### What waits for the slice that serves it

Stage 1's contract slice kept one rule: an operation the API already serves changes only in the slice that serves the change, so `dev` keeps matching the contract. Three things follow from it:
- **Submissions v2 and buyers' suggestions** (FQ54, FQ55) go into the contract in slice 2d's own first commit. They change `proposeVariant`'s body (the condition and the consent), `decideCatalogProposal`'s outcomes (`request_information`) and `CatalogProposalStatus`. A body field the API ignored would let the app believe a consent was recorded. Studio's queue reads both kinds, so both go together.
- **New upload purposes** go into `UploadPurpose` with the slice that stores them. The database's check on `app.upload.purpose` refuses any value it doesn't know, so slice 4 adds the shop's `offer_photo`. The buyer's `request_photo` and `case_evidence` are part 2's own operations, since a buyer has no merchant.
- **`StudioOverview`'s new queues** come with the slices that open them.

Stage 1's `searchVariants`, `getVariant`, `listCategories` and `recordStockMovement` keep their shapes. Slice 2b changes only what they read: published entries in their current version.

## Part 1's operations

Working names from `docs/plans/stage-2-api.md` section 3, settled here in the repository's conventions:
- previews are a `POST` to a `…-previews` collection, applied by an idempotent `POST` with `PreviewApplication` (S01's, S14's and the merge's pattern);
- decisions are idempotent and versioned `POST`s to `…/decisions`;
- drafts are a versioned `PUT`.

Every Studio operation is admin's alone (`docs/TECH-DESIGN.md` section 9; cat §13.1).

| Operation | Method and path | Notes |
|---|---|---|
| `listStudioCategories` | `GET /v1/studio/categories` | Every category with its published and draft schema versions and depth |
| `createStudioCategory` | `POST /v1/studio/categories` | Idempotent; a parent, depth at most 3 (the journal's follow-up from PR #42) |
| `getStudioCategory` | `GET /v1/studio/categories/{category_id}` | |
| `saveCategorySchemaDraft` | `PUT /v1/studio/categories/{category_id}/schema-draft` | Versioned; each attribute's French label, type (a choice, a number with its unit, yes or no), whether a variant must state it, its choices, its comparison rule, whether cards show it (cat §3.1; ai §5.2) |
| `publishCategorySchema` | `POST /v1/studio/categories/{category_id}/schema-publications` | Idempotent and versioned; a published schema version never changes |
| `listStudioShopTypes` | `GET /v1/studio/shop-types` | |
| `createShopType` | `POST /v1/studio/shop-types` | Idempotent |
| `updateShopType` | `PATCH /v1/studio/shop-types/{shop_type_id}` | Versioned |
| `previewShopType` | `GET /v1/studio/shop-types/{shop_type_id}/preview` | What a merchant choosing it would browse (cat §3.1); navigation only (T65) |
| `listStudioCatalog` | `GET /v1/studio/catalog-entries` | By text, kind, state, category and family |
| `getStudioCatalogEntry` | `GET /v1/studio/catalog-entries/{entry_id}` | Its published and draft versions |
| `createCatalogFamily` | `POST /v1/studio/catalog-families` | Idempotent; a draft, with the values every variant of it states and its required attributes |
| `createCatalogVariant` | `POST /v1/studio/catalog-variants` | Idempotent; a draft in a family; exact, or generic with every required attribute (FQ53) |
| `saveCatalogVersion` | `PUT /v1/studio/catalog-entries/{entry_id}/draft` | Versioned; from the draft, else the published version; every field until the first publication, then spelling, aliases, the image, a verified barcode, newly stated attributes and newly allowed conditions; a material change answers MATERIAL_CHANGE (T64; CAT-07) |
| `previewCatalogPublish` | `GET /v1/studio/catalog-entries/{entry_id}/publish-preview` | The checks, the probable duplicates by exact attributes, and the public card as it will read (the mobile preview, cat §3.2) |
| `publishCatalogEntry` | `POST /v1/studio/catalog-entries/{entry_id}/publications` | Idempotent and versioned; CATALOG_CHECKS_FAILED with the failed checks, among them `family` (a variant only after its family) |
| `discardCatalogDraft` | `POST /v1/studio/catalog-entries/{entry_id}/draft-discards` | Idempotent and versioned; a published entry keeps its version; one never published is archived as such, since nothing is deleted |
| `previewCatalogArchive` | `POST /v1/studio/catalog-archive-previews` | Counts only (T8) |
| `archiveCatalogEntry` | `POST /v1/studio/catalog-archives` | Idempotent; PREVIEW_STALE |
| `createStudioCatalogUpload` | `POST /v1/studio/catalog-images` | Idempotent; Studio's own upload, JPEG, PNG or WebP (cat §4.2), answering the image's id and its signed upload URL; `createUpload`'s replay rules (a fresh URL until the file arrives, then STATE_CONFLICT) |
| `listStudioCatalogImages` | `GET /v1/studio/catalog-images` | The photo library, by state |
| `getStudioCatalogImage` | `GET /v1/studio/catalog-images/{image_id}` | Its record (ADR-046), state and the entries that show it |
| `createCatalogImageReadUrl` | `POST /v1/studio/catalog-images/{image_id}/read-urls` | The private original under review, through a short-lived URL (T14) |
| `decideCatalogImage` | `POST /v1/studio/catalog-images/{image_id}/decisions` | Idempotent and versioned; approve with the rights basis, the source, what it shows (exactly one variant, or representative), the French alt text and the identity checked; or reject with a reason |
| `revokeCatalogImage` | `POST /v1/studio/catalog-images/{image_id}/revocations` | Idempotent and versioned; an optional replacement, else the placeholder; answers the entries it changed and what each shows now (the web plan's ask 5) |
| `listShopTypes` | `GET /v1/shop-types` | Public |
| `searchCatalog` | `GET /v1/catalog/entries` | Public; published entries by exact identifiers, aliases, then words; filters by category, shop type, family, brand and kind; the approved image labelled exact or representative, or none for the labelled placeholder; no query text logged (T68) |
| `getCatalogEntry` | `GET /v1/catalog/entries/{entry_id}` | Public; a family with its published variants, or one variant |
| `getCategorySchema` | `GET /v1/categories/{category_id}/schema` | Public; the published attributes, for the composer's manual form |
| `countCatalogRegistrations` | `POST /v1/catalog/counts` | Signed in; per entry, the branches in the buyer's Mes zones and a request's added zones that the predicate's branch-side terms hold for and that registered it, labelled as registrations (ai §7.3; T73); an unpublished id counts zero. A read by `POST`, so ids and zones stay out of URLs |
| `listBranchProducts` | `GET /v1/branches/{branch_id}/products` | Mes produits, by state and availability |
| `registerBranchProducts` | `POST /v1/branches/{branch_id}/products` | Idempotent; explicit selections with `confirmed: true`; each row registered, unchanged or rejected with its reason (cat §12.1) |
| `updateBranchProducts` | `POST /v1/branches/{branch_id}/product-changes` | Idempotent; pause, resume, re-confirm, set availability or remove, each row with its version; a removed row is kept, removed (the app plan's bulk removal) |

Readings, flagged in the PR:
- **`setCatalogMainImage` is folded into `saveCatalogVersion`.** An image belongs to a version (cat §2.3: "correct spelling or photo quality through versioned updates"; T64), so choosing one is a new draft version.
- **The counts are an operation of their own,** `countCatalogRegistrations`, signed in. `searchCatalog` stays public like Stage 1's catalog reads (guests can browse, T19), and a count needs a buyer's zones. Guests get no counts.
- **"Review" is a draft marked ready** (`ready_for_review`). Only Studio admin writes, so the spec's draft, review, published and archived states need no second actor; publishing takes a draft in either state.
- **The labelled placeholder is no image.** An entry without an approved image carries none, and the client shows the design system's labelled placeholder (FQ19, FQ56). On `dev` Studio approves the placeholder as representative (`image: {source: "placeholder"}`); `prod` refuses it.
- **An entry's id names a family or a variant:** `app.product` or `app.variant` (ADR-044), unique across both. The public `CatalogEntry` is a union told apart by `kind`, so the app reads a family's and a variant's fields without guessing.
- **A draft is fully editable until its first publication,** and can be discarded (`discardCatalogDraft`): T64 protects a published identity, so MATERIAL_CHANGE applies only after it. An entry never published is archived when discarded, since nothing is deleted.
- **A variant publishes only after its family** (the check `family`), and states each attribute the family states with the family's value, so no public read names a draft. A shop type's public `family_ids` are its published families.
- **An exact image names the variant it shows** (cat §4.2's product association) and may be shown on it alone; a representative one goes on a family or a look-alike.
- **A revocation doesn't rewrite versions.** The versions that name a revoked image stay as they are (T64); the API resolves the image when it reads them, showing the replacement the revocation named or the placeholder, which is ADR-046's "falls back" without a second image relation.
- **The counts are the spec's honest count** (ai §7.3: real eligible branches), in the caller's own zones and a request's added zones, as a request takes them, with RATE_LIMITED as any read. An unpublished id counts zero, the same whatever the reason (T7). A count names no branch; with one branch in a small zone it tells that some branch there registered the product, which is what the buyer's screen shows.
- **Mes produits removes in the batch** (`action: "remove"`), with the batch's key, so a retry after a lost answer is answered, not refused.

New error codes, each with its message in `packages/contracts/strings/shared.errors.json`:
- `CATALOG_CHECKS_FAILED` (409; `failed_checks` names each);
- `MATERIAL_CHANGE` (422; `param` names the field: a materially different model, pack or specification is a new entry).

## Tests first

In `packages/contracts/src/contract.test.ts`:
- 88 operations (55 and 33);
- the preview codes: `archiveCatalogEntry` joins PREVIEW_STALE's users;
- URLs: `CatalogImageSize.url` (an approved public derivative) and `ImageReadUrl.url` (Studio's short-lived URL) join the list;
- every public catalog answer, and Mes produits' answers, pinned field by field at every depth (`CatalogEntry`, `CatalogEntryPage`, `CategorySchema`, `ShopTypeList`, `BranchProductPage`, `BranchProductBatch`), as `PublicStorefront` is, so nothing added to a shared schema reaches guests or shops unseen; each public catalog read answers one of them;
- `countCatalogRegistrations` names no shop, branch, price, stock or quote;
- the request schemas: a registration only with `confirmed: true`, one to 100 distinct rows; a change batch with `remove`, no row twice; a variant with one or both conditions and one image choice; a schema's attribute by its type (choices only for a choice, a unit and an order only for a number); an exact image's approval naming its variant; counts in at most 50 added zones.

The tests that check every operation's example, every error's message and example, every open answer and no unknown key run on the new operations as on the others. `mock.test.ts` reads every new `GET` from Prism.

In the API, `services/api/src/routes.ts` plans the 33 operations with the slice that builds each (2b, 2p, 2c), and `app.test.ts` checks them. The Studio smoke tests (`pnpm --filter @monbro/studio test:smoke`) run before the push; nothing they use changes.

## For the other lanes

Sent through the coordinator once the PR opens:
- web: the S02 operations, the photo library's states, the CSP host (`SUPABASE_URL`), and what waits for 2d;
- app: the catalog's public reads, the counts, Mes produits, and what waits for 2d.
