// Mes produits (M07; cat §5, §11, §12.1; ADR-044, ADR-045; T64, T65): the published variants a
// branch says it sells, in a condition, each registration the branch's own. A registration is what
// lets a branch see demand for a product, through the one eligibility predicate (T65); a shop type,
// a category or a pending submission grants nothing. Registering needs no price or stock count:
// availability may stay unknown (cat §5.1), and stock is confirmed before any offer. A shop may give
// both as it lists a product, on one page saved once (`saveBranchProduct`; ADR-090).
import Type from "typebox";

import { amountXof, BranchRef, cursor, id, input, instant, page, serverTime, version } from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { CatalogEntryStatus, CatalogVariantEntry, CatalogVariantSummary, ItemCondition } from "./catalog.ts";
import { branchPriceFields, PricesHiddenReason } from "./prices.ts";
import { BranchProductDetails, BranchProductDetailsSave } from "./shop-details.ts";
import { StockCounts } from "./stock.ts";

export const RegistrationState = named(
  "RegistrationState",
  "active grants demand for it; paused grants none until resumed; removed is kept for history and grants none (cat §5.3).",
  Type.Enum(["active", "paused", "removed"]),
);

export const Availability = named(
  "Availability",
  "What the branch says about its stock of it now: unknown still grants demand, since stock is confirmed before an offer; unavailable grants none (cat §8.1).",
  Type.Enum(["unknown", "available", "unavailable"]),
);

const branchProductFields = {
  id: id("The registration's id."),
  branch: BranchRef,
  variant: CatalogVariantSummary,
  variant_status: CatalogEntryStatus,
  condition: ItemCondition,
  state: RegistrationState,
  availability: Availability,
  confirmed_at: instant("When the branch last confirmed it sells it, or said it has it again."),
  version: version(),
  registered_at: instant("When it was registered."),
  updated_at: instant("When it last changed."),
};

export const BranchProduct = named(
  "BranchProduct",
  "A branch's registration of a variant in one condition (cat §5.1): one per branch, variant and condition. Once Studio archives the variant (`variant_status`), it grants nothing and can only be removed; a merge moves it to the variant merged into (slice 2c).",
  Type.Object(branchProductFields),
);

export const BranchProductPage = page(
  "BranchProductPage",
  "A page of a branch's registrations, by the variant's title, then condition, then id.",
  BranchProduct,
);

// A product with its price and its count (ADR-090): what the shop's own pages read and save.

export const BranchProductPrice = named(
  "BranchProductPrice",
  "The shop's price for the product, as its line in the price list says it (`BranchPrice`). It's there exactly when the reader may give one here, so its presence alone opens the page's price: they hold `confirm_prices`, the branch's prices can reach buyers (no `prices_hidden_reason`), and the product can have one, being new, neither paused nor archived, and one Le Prix du Jour compares or will from its first price on. For a product the branch doesn't sell now, `current` is false without a reason; when `expires_at` is still ahead, listing it again shows this price again.",
  Type.Object(branchPriceFields),
);

export const BranchProductStock = named(
  "BranchProductStock",
  "How many the branch has of the product in that condition, as in `listBranchStock`, for all its staff. Absent when no movement was ever recorded: the version to send is then 0. A new count is asked only of those who hold `adjust_stock`.",
  Type.Object({
    counts: StockCounts,
    version: version("The line's version, sent back with a new count (`count.expected_version`)."),
  }),
);

const priceAndStock = { price: opt(BranchProductPrice), stock: opt(BranchProductStock) };

export const BranchListedProduct = named(
  "BranchListedProduct",
  "A line of Mes produits: the registration, with its price and its count (M07; ADR-090). A removed one has neither.",
  Type.Object({ ...branchProductFields, ...priceAndStock }),
);

const pricesHidden = opt(PricesHiddenReason);

export const BranchProductNoPrice = named(
  "BranchProductNoPrice",
  "Why this product can't have a price here, whatever its registration says: used (only new goods are compared: FQ108); not_exact (its catalog record lacks something two shops' prices need to be for the same thing: Studio completes it); stopped (Studio stopped comparing it).",
  Type.Enum(["used", "not_exact", "stopped"]),
);

export const BranchListedProductPage = named(
  "BranchListedProductPage",
  "A page of Mes produits, by the variant's title, then condition, then id.",
  Type.Object({
    items: Type.Array(BranchListedProduct),
    prices_hidden_reason: pricesHidden,
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    server_time: opt(serverTime()),
  }),
);

export const BranchProductStanding = named(
  "BranchProductStanding",
  "Where the registration stands. A removed one isn't here: listing the product again makes a new one.",
  Type.Object({
    id: id("The registration's id, for `updateBranchProducts`."),
    version: version(),
    state: Type.Enum(["active", "paused"]),
    availability: Availability,
  }),
);

export const BranchProductLine = named(
  "BranchProductLine",
  "The product in one condition, at this branch. Without `registration`, the branch doesn't sell it so. `no_price_reason` is for those who hold `confirm_prices`, never beside `price`; a paused or an archived product says so itself, and `prices_hidden_reason` speaks for the whole branch.",
  Type.Object({
    condition: ItemCondition,
    registration: opt(BranchProductStanding),
    ...priceAndStock,
    no_price_reason: opt(BranchProductNoPrice),
    details: opt(BranchProductDetails),
  }),
);

export const BranchProductSheet = named(
  "BranchProductSheet",
  "One product for the page that lists it or changes it (M07; ADR-090): its catalog entry, and what the branch has said of it. Every version `saveBranchProduct` asks for is here, also for a product the branch removed.",
  Type.Object({
    branch: BranchRef,
    variant: CatalogVariantEntry,
    lines: Type.Array(BranchProductLine, {
      description:
        "One for each condition the variant allows, new first, and for one it no longer allows that the branch still has registered. Of an archived variant, those the branch registered: they can only be removed.",
    }),
    prices_hidden_reason: pricesHidden,
    server_time: serverTime(),
  }),
);

export const BranchProductPriceSave = named(
  "BranchProductPriceSave",
  "The price a customer pays in the shop. While the product is in stock, buyers read it for 24 hours from the save, an unchanged amount too (T2).",
  input({
    amount_xof: amountXof("The shop's ordinary retail price for one.", 1),
    expected_version: Type.Integer({ minimum: 0, description: "`price.version` as read: 0 until its first price." }),
  }),
);

export const BranchProductCountSave = named(
  "BranchProductCountSave",
  "How many the shop has, counted: the same inventory count as `recordStockMovement`'s.",
  input({
    counted_on_hand: Type.Integer({ minimum: 0, maximum: 1_000_000 }),
    expected_version: Type.Integer({
      minimum: 0,
      description: "`stock.version` as read: 0 when it was never counted.",
    }),
  }),
);

export const BranchProductSave = named(
  "BranchProductSave",
  "A product as the shop lists it or changes it, on one page: that it sells it in this condition and, when it says so, at what price and how many it has, or whether it has any. Left out, the price, the count and the shop's own details stay as they are.",
  input({
    variant_id: id("A published variant."),
    condition: ItemCondition,
    expected_version: Type.Integer({
      minimum: 0,
      description: "`registration.version` as read: 0 when the branch doesn't sell it so yet, or no longer does.",
    }),
    price: opt(BranchProductPriceSave),
    count: opt(BranchProductCountSave),
    availability: opt(
      Type.Enum(["available", "unavailable"], {
        description:
          "Whether it's in stock, said without counting: for those who may not count (a sales clerk), and never together with `count`, which says it by itself.",
      }),
    ),
    details: opt(BranchProductDetailsSave),
  }),
);

export const BranchProductSaved = named(
  "BranchProductSaved",
  "The product after the save, as Mes produits lists it, with the shop's own details when it has some.",
  Type.Object({
    product: BranchListedProduct,
    details: opt(BranchProductDetails),
    prices_hidden_reason: pricesHidden,
    server_time: serverTime(),
  }),
);

export const BranchProductSelection = named(
  "BranchProductSelection",
  "One product the branch says it sells: a published variant, never a family, in a condition the variant allows, with what it says of its stock now (M07 / Variante et état): unknown when left out (cat §5.1); unavailable registers it without granting demand until it's available or unknown again (cat §8.1). A row naming an active registration again changes nothing, its availability included: `updateBranchProducts`' `set_availability` changes it.",
  input({
    variant_id: id(),
    condition: ItemCondition,
    availability: opt(Availability),
  }),
);

export const BranchProductRegistration = named(
  "BranchProductRegistration",
  "Register products at the branch, explicitly (cat §5.2: no preselected product claims). One `Idempotency-Key` for the batch: a retry after a network failure returns the first answer and registers nothing twice (cat §12.1).",
  input({
    selections: Type.Array(BranchProductSelection, { minItems: 1, maxItems: 100, uniqueItems: true }),
    confirmed: Type.Literal(true, { description: "The staff member confirmed the summary of what the branch sells." }),
  }),
);

export const BranchProductRejection = named(
  "BranchProductRejection",
  "Why a row changed nothing: not_published (a draft, or no such variant the caller may see); archived (a registration of an archived variant can only be removed); family (a family is never registered, FQ53); condition_not_allowed; version_conflict (the registration changed since it was read); removed (a removed registration is registered again, not resumed or changed).",
  Type.Enum(["not_published", "archived", "family", "condition_not_allowed", "version_conflict", "removed"]),
);

const rowOf = {
  variant_id: opt(id("A registration's row: its variant, as sent.")),
  condition: opt(ItemCondition),
  registration_id: opt(id("A change's row: its registration, as sent.")),
};
export const BranchProductRegistered = named(
  "BranchProductRegistered",
  "The row registered the variant in that condition, active, with the availability sent.",
  Type.Object({
    outcome: Type.Literal("registered"),
    variant_id: id(),
    condition: ItemCondition,
    registration: BranchProduct,
  }),
);
export const BranchProductChanged = named(
  "BranchProductChanged",
  "The row changed the registration.",
  Type.Object({ outcome: Type.Literal("changed"), registration_id: id(), registration: BranchProduct }),
);
export const BranchProductUnchanged = named(
  "BranchProductUnchanged",
  "The row asked for what already held: an active or paused registration registered again (`updateBranchProducts` resumes or changes it), or a change to the state it has.",
  Type.Object({ outcome: Type.Literal("unchanged"), ...rowOf, registration: BranchProduct }),
);
export const BranchProductRejected = named(
  "BranchProductRejected",
  "The row changed nothing, for its reason; a rejected row is never active (cat §12.1).",
  Type.Object({ outcome: Type.Literal("rejected"), ...rowOf, reason: BranchProductRejection }),
);
export const BranchProductResult = tagged("BranchProductResult", "One row's result, in the order sent.", "outcome", [
  BranchProductRegistered,
  BranchProductChanged,
  BranchProductUnchanged,
  BranchProductRejected,
]);

export const BranchProductBatch = named(
  "BranchProductBatch",
  "A batch's results, in the order sent: it may partly succeed (cat §12.1).",
  Type.Object({
    id: id("The batch's id."),
    branch: BranchRef,
    results: Type.Array(BranchProductResult),
    server_time: serverTime(),
  }),
);

const changeTarget = {
  registration_id: id(),
  expected_version: version("The registration's version, as read."),
};
export const BranchProductPause = named(
  "BranchProductPause",
  "Pause it: it grants no new demand at once; reservations and receipts already made stay (cat §5.3).",
  input({ action: Type.Literal("pause"), ...changeTarget }),
);
export const BranchProductResume = named(
  "BranchProductResume",
  "Resume a paused registration.",
  input({ action: Type.Literal("resume"), ...changeTarget }),
);
export const BranchProductConfirm = named(
  "BranchProductConfirm",
  "Confirm the branch still sells it: its `confirmed_at` becomes now.",
  input({ action: Type.Literal("confirm"), ...changeTarget }),
);
export const BranchProductAvailability = named(
  "BranchProductAvailability",
  "Say whether it's in stock now.",
  input({ action: Type.Literal("set_availability"), ...changeTarget, availability: Availability }),
);

export const BranchProductRemove = named(
  "BranchProductRemove",
  "Remove it: it grants no demand at once and is kept, removed, for history; commitments already made stay (cat §5.3). Registering the variant again makes a new registration.",
  input({ action: Type.Literal("remove"), ...changeTarget }),
);

export const BranchProductChange = tagged("BranchProductChange", "One change to a registration.", "action", [
  BranchProductPause,
  BranchProductResume,
  BranchProductConfirm,
  BranchProductAvailability,
  BranchProductRemove,
]);

export const BranchProductChanges = named(
  "BranchProductChanges",
  "Change registrations at the branch, explicitly (cat §5.2: bulk pause, removal or re-confirm with explicit confirmation), each with its version; one registration twice answers INVALID_REQUEST naming `changes`. One `Idempotency-Key` for the batch: a retry after a lost answer returns the first answer.",
  input({
    changes: Type.Array(BranchProductChange, { minItems: 1, maxItems: 100, uniqueItems: true }),
    confirmed: Type.Literal(true, { description: "The staff member confirmed the changes." }),
  }),
);
