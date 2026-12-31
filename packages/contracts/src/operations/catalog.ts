// Stage 1's catalog and stock operations, in their first form (spec §6, §9, §26; M07, M11; T20, T22,
// T23). The catalog is public to read; a branch's stock is its staff's alone, and another branch's
// stock answers NOT_FOUND (spec §32; T7).
import Type from "typebox";

import { id, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import {
  BranchListedProductPage,
  BranchProductBatch,
  BranchProductChanges,
  BranchProductRegistration,
  BranchProductSave,
  BranchProductSaved,
  BranchProductSheet,
  Availability,
  RegistrationState,
} from "../schemas/assortment.ts";
import {
  CatalogBrandPage,
  CatalogCounts,
  CatalogCountsRequest,
  CatalogEntry,
  CatalogEntryKind,
  CatalogEntryPage,
  CatalogProposal,
  CatalogProposalAnswer,
  CatalogProposalCreate,
  CatalogProposalPage,
  CatalogProposalStatus,
  CatalogProposalWithdrawal,
  CatalogSuggestion,
  CatalogSuggestionAnswer,
  CatalogSuggestionCreate,
  CatalogSuggestionPage,
  CatalogSuggestionStatus,
  CategoryList,
  CategorySchema,
  ItemCondition,
  ShopTypeList,
  Variant,
} from "../schemas/catalog.ts";
import { StockMovement, StockMovementCreate, StockMovementPage, StockPage } from "../schemas/stock.ts";

export const CATALOG_OPERATIONS: Operation[] = [
  {
    id: "listCategories",
    method: "get",
    path: "/v1/categories",
    summary: "List the categories",
    description: "The shared catalog's active categories. Public.",
    public: true,
    ok: { status: 200, json: CategoryList },
  },
  {
    id: "getVariant",
    method: "get",
    path: "/v1/catalog/variants/{variant_id}",
    summary: "Read a variant",
    description:
      "The catalog's current record of a variant, merged or archived ones included. An agreement never reads its label here: it carries its own snapshot (spec §26; T59). Public.",
    public: true,
    ok: { status: 200, json: Variant },
  },
  {
    id: "proposeVariant",
    method: "post",
    path: "/v1/catalog/proposals",
    summary: "Propose a missing product",
    description:
      "From a branch the caller works at (M07; T20). Studio reviews it (S02). Pending, it grants nothing: no request, price inquiry or plan reaches the branch on its basis (cat §6.1; T64, T65). With `register_if_approved`, an approval registers it at the branch in its condition, once, if everything still holds (cat §6.2; FQ54); the decision says whether it did. An attribute the category's schema refuses answers INVALID_REQUEST naming it. A branch the caller has no grant at answers NOT_FOUND (T7).",
    idempotent: true,
    body: CatalogProposalCreate,
    ok: { status: 201, json: CatalogProposal },
    errors: ["FORBIDDEN", "MEDIA_NOT_READY"],
  },
  {
    id: "listCatalogProposals",
    method: "get",
    path: "/v1/merchants/{merchant_id}/catalog-proposals",
    summary: "List a merchant's proposed products",
    description:
      "The proposals made from the branches where the caller works, to track review (M07); the owner sees every branch's (spec §18). Filtered by branch (Mes produits' pending cards, cat §5.1) or by status.",
    query: Type.Object({
      branch_id: opt(id("Only this branch's: one the caller doesn't work at answers NOT_FOUND (T7).")),
      status: opt(CatalogProposalStatus),
      ...pageQuery,
    }),
    ok: { status: 200, json: CatalogProposalPage },
  },
  {
    id: "listBranchStock",
    method: "get",
    path: "/v1/branches/{branch_id}/stock",
    summary: "Read a branch's stock",
    description:
      "For the branch's staff (M11; spec §9): on hand, free, reserved and pooled for each variant, in each condition it holds (ADR-052), and the units promised but not found (`uncovered`), while any are.",
    query: Type.Object({ variant_id: opt(id("Only this variant.")), condition: opt(ItemCondition), ...pageQuery }),
    ok: { status: 200, json: StockPage },
  },
  {
    id: "recordStockMovement",
    method: "post",
    path: "/v1/branches/{branch_id}/stock-movements",
    summary: "Record a stock movement",
    description:
      "For the owner or a manager there (spec §18: managers adjust inventory). One idempotent movement of the branch's ledger, under its lock (T22, T24, T54). A count, and a movement queued offline, carry the line's version: one that would overwrite or repeat a movement it didn't see answers VERSION_CONFLICT. Free stock never goes below zero (T23): a shelf sale past it answers STOCK_CONFLICT with the free stock now, and a discrepancy past the units on hand STOCK_CONFLICT with the units on hand, each moving nothing; a count or a discrepancy that finds fewer units than reservations hold records what it found and leaves the rest of the promises `uncovered` (spec §9: nothing cancelled, nothing new reserved from the line until they're covered). A merged or archived variant answers STATE_CONFLICT. A `condition` its latest published catalog version doesn't allow (new alone for a variant never published), or none for a variant that doesn't allow new, answers INVALID_REQUEST naming `condition`. A branch may hold a variant new and used, each its own line (ADR-052). A count of 0 marks the product the branch registered `unavailable`; units received, or a count above 0, put one marked so back to `available` (ADR-090).",
    idempotent: true,
    body: StockMovementCreate,
    ok: { status: 201, json: StockMovement },
    errors: ["FORBIDDEN", "STOCK_CONFLICT", "VERSION_CONFLICT", "STATE_CONFLICT"],
  },
  {
    id: "listStockMovements",
    method: "get",
    path: "/v1/branches/{branch_id}/stock-movements",
    summary: "Read a branch's stock history",
    description: "For the branch's staff (M11: review allocation history).",
    query: Type.Object({ variant_id: opt(id("Only this variant.")), condition: opt(ItemCondition), ...pageQuery }),
    ok: { status: 200, json: StockMovementPage },
  },
];

/**
 * Catalog v2's public reads (cat §2, §3; ai §7.3; T64, T71) and Mes produits (M07; cat §5, §12.1;
 * T65), built by Stage 2's slices 2b (the reads) and 2c (the counts and Mes produits).
 */
export const CATALOG_V2_OPERATIONS: Operation[] = [
  {
    id: "listShopTypes",
    method: "get",
    path: "/v1/shop-types",
    summary: "List the shop types",
    description:
      "The shop types and the categories and families each shows: a filter for merchants choosing their products in Mes produits, never a grant to see demand (cat §2.1, §5.1; T65). Public.",
    public: true,
    ok: { status: 200, json: ShopTypeList },
  },
  {
    id: "searchCatalog",
    method: "get",
    path: "/v1/catalog/entries",
    summary: "Search the catalog",
    description:
      "Published families and variants in their current version, in three steps (cat §3.3, ADR-041): an exact identifier (a model reference, spaces and dashes aside, or a verified barcode) first; then every word of the query starting a word of the title, Studio's aliases, the brand, the model or the grade; then the French words' stems; accents, case and punctuation aside. In a list of variants alone (`kind` `variant`, a `brand` or a `family_id`), a variant answers to its family's words too, while the family is in search: \"savon\" finds a soap whose own title doesn't say so. Never a draft, a submission, a request, an offer or a shop (FQ52); a result proposes and decides nothing (T65). Each carries its approved image, exact, or representative and then labelled so (ADR-091), or none for the labelled placeholder (T71). The query's text is never logged (T68). Public.",
    public: true,
    query: Type.Object({
      q: opt(
        Type.String({ minLength: 1, maxLength: 100, description: 'Words, a model or a barcode: "télé 43 wifi".' }),
      ),
      category_id: opt(id("Only this category and its subcategories.")),
      shop_type_id: opt(id("Only what this shop type shows.")),
      family_id: opt(id("Only this family's variants.")),
      brand: opt(
        Type.String({
          minLength: 1,
          maxLength: 60,
          description: "Only this brand's variants, accents, case, punctuation and spacing aside.",
        }),
      ),
      kind: opt(CatalogEntryKind),
      ...pageQuery,
    }),
    ok: { status: 200, json: CatalogEntryPage },
  },
  {
    id: "listCatalogBrands",
    method: "get",
    path: "/v1/catalog/brands",
    summary: "List the catalog's brands",
    description:
      'The brands of the published variants `searchCatalog` finds with these filters in a list of variants alone (`kind` `variant`: only variants have a brand), each with its count, for M07 / Recherche\'s "Marque" picker (cat §5.2); "Toutes" is the app\'s own, sending no `brand`. Never a draft, a shop, a price or stock (FQ52). The query\'s text is never logged (T68). Public.',
    public: true,
    query: Type.Object({
      q: opt(Type.String({ minLength: 1, maxLength: 100, description: "As `searchCatalog`'s." })),
      category_id: opt(id("Only this category and its subcategories.")),
      shop_type_id: opt(id("Only what this shop type shows.")),
      family_id: opt(id("Only this family's variants.")),
      ...pageQuery,
    }),
    ok: { status: 200, json: CatalogBrandPage },
  },
  {
    id: "getCatalogEntry",
    method: "get",
    path: "/v1/catalog/entries/{entry_id}",
    summary: "Read a catalog entry",
    description:
      "A published family with its published variants, or one variant; an archived one reads as archived and takes nothing new (cat §2.3). A draft answers NOT_FOUND (T7). Public.",
    public: true,
    ok: { status: 200, json: CatalogEntry },
  },
  {
    id: "getCategorySchema",
    method: "get",
    path: "/v1/categories/{category_id}/schema",
    summary: "Read a category's attributes",
    description:
      "The category's published attribute schema, for the composer's manual form and the filters (cat §3.1; ai §5.2). A category without a published schema, or not offered (closed, or under a closed category), answers NOT_FOUND. Public.",
    public: true,
    ok: { status: 200, json: CategorySchema },
  },
  {
    id: "countCatalogRegistrations",
    method: "post",
    path: "/v1/catalog/counts",
    summary: "Count the branches that registered entries",
    description:
      "For the buyer choosing what to ask for (B05, B07): per entry, the branches in the buyer's Mes zones and the zones the request adds, whose shop, branch, zone and switches allow demand and that registered it, active and not marked unavailable, in any condition its catalog allows (the eligibility predicate for a demand that requires nothing and takes either condition, T65). For an exact variant, the real eligible branches; for a family, the potentially matching catalog coverage before the buyer's requirements, to be labelled as such (ai §7.3); previewIntent gives a request's own count. Counts of registrations, never of stock, prices, quotes or plans, naming no branch (T73). An id that names no published entry counts zero, whatever the reason, so a draft reads as an unknown id (T7). It counts only in the caller's own zones and the zones a request adds. An account may read counts 60 times in 10 minutes, the window starting at its first read; past that it answers RATE_LIMITED with `retry_after_seconds`, before anything it asks is looked up (an added zone that isn't active counts as a read). A read sent as a `POST`, so the ids stay out of URLs and logs. An added zone that isn't active answers ZONE_NOT_ACTIVE.",
    body: CatalogCountsRequest,
    ok: { status: 200, json: CatalogCounts },
    errors: ["ZONE_NOT_ACTIVE"],
  },
  {
    id: "listBranchProducts",
    method: "get",
    path: "/v1/branches/{branch_id}/products",
    summary: "Read a branch's products",
    description:
      "Mes produits (M07; cat §5.1): the branch's registrations, with each variant's approved image, condition, state and availability, for its staff; how many it has, once counted; and its price, where the reader may give one (ADR-090). `prices_hidden_reason`, for those who hold `confirm_prices`, says why none of the branch's prices reaches buyers. Another shop's branch answers NOT_FOUND (T7).",
    query: Type.Object({ state: opt(RegistrationState), availability: opt(Availability), ...pageQuery }),
    ok: { status: 200, json: BranchListedProductPage },
  },
  {
    id: "getBranchProduct",
    method: "get",
    path: "/v1/branches/{branch_id}/products/{variant_id}",
    summary: "Read one product for its page",
    description:
      "For the branch's staff, to list a product or change it on one page (M07; ADR-090): its catalog entry with its photographs, and for each condition where its registration stands, its price and its count, each with the version `saveBranchProduct` asks for; and the shop's own details on it, its photos' addresses included, for all its staff (ADR-092, ADR-104). A price is there only where the reader may give one; for those who hold `confirm_prices`, `prices_hidden_reason` and `no_price_reason` say why there's none. An id that names no published variant, a family's and a draft's included, answers NOT_FOUND, as another shop's branch does (T7).",
    ok: { status: 200, json: BranchProductSheet },
  },
  {
    id: "saveBranchProduct",
    method: "post",
    path: "/v1/branches/{branch_id}/product-saves",
    summary: "List a product, or change it, in one save",
    description:
      "For staff there holding a catalog task (owner, manager, sales clerk): says that the branch sells a published variant in a condition and, when sent, its price and how many it has, together or not at all (M07; ADR-090). Not registered yet, it's registered, active; registered, it's confirmed, unless the save has `details` alone, and a paused one stays paused. A price needs `confirm_prices` and counts for 24 hours (T1, T2); a pack Le Prix du Jour doesn't follow yet is followed from its first price, unless Studio stopped it. A count needs `adjust_stock` (owner, manager), else FORBIDDEN, which names nothing. A count of 0 marks the product unavailable, one above it available. Without a count, `availability` says it, whatever the stock's own count (a price still waits for a free unit: `no_free_unit`). A price alone marks it available, unless `stock.counts.on_hand` is 0: then it's unavailable, and `price.not_current_reason` says so. The shop's own `details` (ADR-092), when sent, become exactly what's sent, for whoever may list the product: a new note or recording reaches buyers at once, beside its price of the day and on the offers sent or revised from then on; an offer already sent keeps the ones it had (T72). Its own photos of the product, 3 at most (ADR-104), reach buyers beside its price alone, once their public copies are made, a few moments later; left out, `details.photo_upload_ids` changes none. The same ones change nothing. They have the registration's version. Each part has its own version, and `param` says which one is refused, by name: VERSION_CONFLICT with `expected_version`, `price` or `count` and that part's version now (absent when it's gone: read the product again), when it changed since it was read; STATE_CONFLICT with `price` when none can be given (`getBranchProduct` has no `price` there), or with `variant_id` when the variant is archived. A price sent with a count of 0, or with `unavailable`, is INVALID_REQUEST naming `price`; `availability` sent with a count, INVALID_REQUEST naming `availability`; a condition the variant doesn't allow, INVALID_REQUEST naming `condition`; a link or an e-mail address in the note, INVALID_REQUEST naming `details.note`; a recording still being checked or refused, MEDIA_NOT_READY naming `details.recording_id` (nothing is kept, so the same key may be sent again), and one the caller can't use, saved before or taken off by Studio included, NOT_FOUND naming it; a photo the same way, each naming its own place, as `details.photo_upload_ids.1`; a photo sent for a used product, INVALID_REQUEST naming `details.photo_upload_ids`; no published variant, NOT_FOUND naming `variant_id`. A retry with the same key answers the same details, their photos' addresses signed again.",
    idempotent: true,
    body: BranchProductSave,
    ok: { status: 201, json: BranchProductSaved },
    errors: ["FORBIDDEN", "VERSION_CONFLICT", "STATE_CONFLICT", "MEDIA_NOT_READY"],
  },
  {
    id: "registerBranchProducts",
    method: "post",
    path: "/v1/branches/{branch_id}/products",
    summary: "Register products at a branch",
    description:
      "For staff there holding a catalog task (owner, manager, sales clerk; FQ41): registers the published variants the branch sells, each in a condition, explicitly (cat §5.2, §12.1). Each row is registered, unchanged (already active or paused) or rejected with its reason, and a rejected row is never active. One Idempotency-Key per batch: a retry returns the first answer. A registration grants demand only through the eligibility predicate (T65); it needs no price or stock count.",
    idempotent: true,
    body: BranchProductRegistration,
    ok: { status: 201, json: BranchProductBatch },
    errors: ["FORBIDDEN"],
  },
  {
    id: "updateBranchProducts",
    method: "post",
    path: "/v1/branches/{branch_id}/product-changes",
    summary: "Change a branch's products",
    description:
      "For staff there holding a catalog task: pauses, resumes, re-confirms, sets the availability of or removes registrations, each with the version it read (cat §5.2, §5.3). A pause, unavailability or removal stops new demand at once and keeps every reservation and receipt already made (CAT-06); a removed registration stays, removed, for history. Each row is changed, unchanged or rejected with its reason. One Idempotency-Key per batch: a retry after a lost answer returns the first answer, so the app knows what happened.",
    idempotent: true,
    body: BranchProductChanges,
    ok: { status: 201, json: BranchProductBatch },
    errors: ["FORBIDDEN"],
  },
  {
    id: "getCatalogProposal",
    method: "get",
    path: "/v1/catalog/proposals/{proposal_id}",
    summary: "Read a proposed product",
    description:
      "One proposal, for the staff of the branch it came from (the owner, every branch's): its state, Studio's requests and the shop's answers, and once decided, the variant and whether the shop's consent registered it (M07 / Ma proposition; cat §6.1, §6.2). Another's answers NOT_FOUND (T7).",
    ok: { status: 200, json: CatalogProposal },
  },
  {
    id: "answerCatalogProposal",
    method: "post",
    path: "/v1/catalog/proposals/{proposal_id}/answers",
    summary: "Answer Studio's request for information",
    description:
      "For staff at its branch holding a catalog task (FQ41): answers the request Studio made (M07 / Informations demandées; cat §6.1), with a message and, if asked, the product described again and more reference photos; it then waits for Studio again. The original stays as submitted. A proposal not waiting for an answer answers STATE_CONFLICT.",
    idempotent: true,
    versioned: true,
    body: CatalogProposalAnswer,
    ok: { status: 201, json: CatalogProposal },
    errors: ["FORBIDDEN", "MEDIA_NOT_READY", "STATE_CONFLICT"],
  },
  {
    id: "withdrawCatalogProposal",
    method: "post",
    path: "/v1/catalog/proposals/{proposal_id}/withdrawal",
    summary: "Withdraw a proposed product",
    description:
      "For staff at its branch holding a catalog task: takes back a proposal waiting for Studio or for the shop's answer (cat §6.1). Final: it grants nothing, and the product proposed again is a new proposal. A decided or withdrawn one answers STATE_CONFLICT.",
    idempotent: true,
    versioned: true,
    body: CatalogProposalWithdrawal,
    ok: { status: 201, json: CatalogProposal },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
  {
    id: "suggestCatalogProduct",
    method: "post",
    path: "/v1/catalog/suggestions",
    summary: "Suggest a product the catalog lacks",
    description:
      "For a signed-in buyer (B06 / Produit à suggérer; cat §6.3; FQ55): Mon Bro's catalog team reviews it. Private to the buyer and Studio: no shop sees it, and nothing is published; the buyer's request stays a draft on the phone until the product is in the catalog and the buyer publishes it. No budget, zone, phone or photo.",
    idempotent: true,
    body: CatalogSuggestionCreate,
    ok: { status: 201, json: CatalogSuggestion },
  },
  {
    id: "listMyCatalogSuggestions",
    method: "get",
    path: "/v1/me/catalog-suggestions",
    summary: "List my suggested products",
    description: "The buyer's own suggestions, newest first (B08 / Suggestion en revue).",
    query: Type.Object({ status: opt(CatalogSuggestionStatus), ...pageQuery }),
    ok: { status: 200, json: CatalogSuggestionPage },
  },
  {
    id: "getMyCatalogSuggestion",
    method: "get",
    path: "/v1/catalog/suggestions/{suggestion_id}",
    summary: "Read a suggested product",
    description:
      "For its buyer: its state, Studio's requests and the buyer's answers, and once resolved, the published entry as the catalog shows it, for the buyer to check before publishing (B08 / Produit ajouté). Another buyer's answers NOT_FOUND (T7).",
    ok: { status: 200, json: CatalogSuggestion },
  },
  {
    id: "answerCatalogSuggestion",
    method: "post",
    path: "/v1/catalog/suggestions/{suggestion_id}/answers",
    summary: "Answer Studio about a suggested product",
    description:
      "For its buyer: answers Studio's request for information (B08 / Informations demandées), then it waits for Studio again. A suggestion not waiting for an answer answers STATE_CONFLICT.",
    idempotent: true,
    versioned: true,
    body: CatalogSuggestionAnswer,
    ok: { status: 201, json: CatalogSuggestion },
    errors: ["STATE_CONFLICT"],
  },
];
