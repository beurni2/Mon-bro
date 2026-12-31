// Le Prix du Jour (B10, B11, M08, S02, W03; spec §6; ux §08; cat §9; ADR-045; T2, T4, T11, T64):
// the prices branches confirmed in the last 24 hours for one exact pack, new, that
// Le Prix du Jour follows, from Studio's choice or a shop's first price (ADR-090).
// A price counts or it doesn't, in one place: the API's own rule, at the server's time, on every
// read (T1, T2). Nothing here is a private offer, a private price answer or a campaign's price
// (T11, T66; FQ51), and no answer gives a buyer an old price.
import Type from "typebox";

import { amountXof, BranchRef, count, cursor, id, input, instant, serverTime, ZoneRef } from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { CatalogVariantRef, CatalogVariantSummary, productImages } from "./catalog.ts";
import { StorefrontPhoto } from "./pro.ts";
import { ShopRecording } from "./shop-details.ts";

const confirmedAt = (what: string) => instant(`When ${what}, by the server's clock (T1).`);
const expiresAt = () =>
  instant(
    "24 hours after `confirmed_at`: from that instant the price no longer counts, whatever any job has done (T2).",
  );

// What buyers and guests read (B04, B10, B11, B31, W03).

export const DailyPriceShop = named(
  "DailyPriceShop",
  'The branch behind a price, as its public storefront names it: shown "<name> · <zone>" ("Alimentation Wend · Pissy"), with the id of its page (B31, W03) and nothing else (T4, T9).',
  Type.Object({
    public_id: id("Its storefront's public id (`getPublicStorefront`; T16)."),
    name: Type.String({ description: "The branch's name." }),
    zone: ZoneRef,
  }),
);

const dailyPriceFields = {
  id: id("The price's id: one per branch and pack."),
  version: Type.Integer({
    minimum: 1,
    description:
      "The price's version: whatever is said of it makes a new one (a confirmation, an unchanged amount included; the shop saying it's unavailable; Studio withdrawing it). Reserving names the one the buyer read (T27).",
  }),
  shop: DailyPriceShop,
  amount_xof: amountXof("The shop's ordinary retail price for one pack.", 1),
  confirmed_at: confirmedAt("the shop confirmed it"),
  expires_at: expiresAt(),
  reservable: Type.Boolean({
    description:
      "Whether one can be reserved at this price now: the branch counts this pack's stock and has a free unit (spec §14; FQ111). False says nothing of its stock and sends to the shop's page. Reserving checks it again (T27).",
  }),
};

export const DailyPrice = named(
  "DailyPrice",
  "A price a branch confirmed for this exact pack, new and in stock, and that counts now (spec §6; T2, T4). The same price has the same id wherever it shows (FQ51).",
  Type.Object(dailyPriceFields),
);

/**
 * Beside a count of what lasts 24 hours: when the first of what it counts ends (T2). `counted` says what that
 * is, naming the count, and `change` what may move it sooner.
 */
export const countUntil = (counted: string, change: string) =>
  opt(
    instant(
      `The soonest \`expires_at\` among ${counted}: from then on, the count isn't known without a new read (T2). Until then, it's what it was at \`server_time\`: ${change} at any moment. Absent when it counts none.`,
    ),
  );
/** Beside a count of shops with a current price for a pack. */
export const countedUntil = countUntil(
  "the prices `shops` counts, which may not be the lowest one's",
  "a shop may confirm a price, or take one down,",
);

export const DailyProduct = named(
  "DailyProduct",
  "A pack Le Prix du Jour follows, with what the shops of the zones asked confirmed for it. With none current, it's listed without a price, never with an old one (cat §9.1; ai §8.1).",
  Type.Object({
    variant: CatalogVariantSummary,
    shops: count("Branches of those zones with a current price for it."),
    lowest: opt(DailyPrice),
    counted_until: countedUntil,
  }),
);

export const DailyProductPage = named(
  "DailyProductPage",
  "A page of followed packs: those with a current price in the zones asked first, then by title, then id. A pack whose price comes or goes between two pages may show twice or be missed.",
  Type.Object({
    items: Type.Array(DailyProduct),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    words_served: Type.Boolean({
      description:
        "Whether a signed-in buyer's search in words starts now (`createDailyPriceGuidance`). False, it would answer AI_UNAVAILABLE, and the page searches by `q` (T69). The same for everyone, a guest too.",
    }),
    voice_served: Type.Boolean({
      description:
        "Whether that search takes the microphone now (ai §11). False, the page draws none. Never true while `words_served` is false.",
    }),
    server_time: serverTime(),
  }),
);

export const ShopProductDetails = named(
  "ShopProductDetails",
  "What a shop says and shows of a product, beside its price of the day alone (ADR-092, ADR-104): its note, its recording, its own photos, one of them at least. They're the shop's own, never Mon Bro's nor the catalog's, and are shown as the shop's: they stand for no price, stock or warranty, and never replace the catalog's photographs (T71). Absent where the shop added nothing or Studio took it off, and, for photos alone, until the first one's public copy is ready. An offer has its own photos of the item offered, so its `details` (`ShopDetails`) show none of these.",
  Type.Object({
    id: id("These details' id: each change of the shop's makes new ones. Reported by it (`reportShopDetails`)."),
    note: opt(
      Type.String({
        minLength: 1,
        maxLength: 300,
        description: "What the shop wrote, in its own words, as it wrote it.",
      }),
    ),
    voice: opt(ShopRecording),
    photos: opt(
      Type.Array(StorefrontPhoto, {
        description:
          "The shop's own photos of the product, in its order, 3 at most: the ones whose public copy is ready, a few moments after the save. Absent when there's none, though the shop may have just added some.",
      }),
    ),
  }),
);

export const ComparedPrice = named(
  "ComparedPrice",
  "A price of the comparison (B11): `DailyPrice`, with what its shop says and shows of the product itself (ADR-092, ADR-104).",
  Type.Object({ ...dailyPriceFields, details: opt(ShopProductDetails) }),
);

export const DailyPriceRange = named(
  "DailyPriceRange",
  "The lowest and the highest current prices of the shops counted: of these zones' shops, never of the city (cat §9.1).",
  Type.Object({
    lowest_xof: amountXof("The lowest.", 1),
    highest_xof: amountXof("The highest: equal to the lowest when there's one price.", 1),
  }),
);

export const DailyPriceComparison = named(
  "DailyPriceComparison",
  "One exact pack's current prices in the zones asked (B11; spec §6). Another brand, grade or pack is another comparison (T64; CAT-07). `shops`, `range` and `prices` are read together, so they agree.",
  Type.Object({
    variant: CatalogVariantSummary,
    images: productImages("The pack's:", "variant.image"),
    variant_version: Type.Integer({ minimum: 1, description: "The entry's published version (T64)." }),
    followed: Type.Boolean({
      description:
        "Whether Le Prix du Jour follows this pack now. False, there's no price, and none can be asked for or watched.",
    }),
    merged_into: opt(CatalogVariantRef),
    shops: count("Branches of those zones with a current price for it."),
    range: opt(DailyPriceRange),
    prices: Type.Array(ComparedPrice, {
      maxItems: 100,
      description:
        "By amount, then the latest confirmation, then id (spec §6): the first hundred, though `shops` and `range` count them all. Empty with no current price.",
    }),
    counted_until: countUntil(
      "the prices `shops` and `range` count, those past the hundredth included",
      "a shop may confirm a price, or take one down,",
    ),
    server_time: serverTime(),
  }),
);

export const StorefrontPrice = named(
  "StorefrontPrice",
  "A current price of this shop's on its own page (B31, W03): the same price, with the same id, as in the comparison (FQ51).",
  Type.Object({
    id: id("The price's id."),
    variant: CatalogVariantSummary,
    amount_xof: amountXof("The shop's ordinary retail price for one pack.", 1),
    confirmed_at: confirmedAt("the shop confirmed it"),
    expires_at: expiresAt(),
  }),
);

// A product on its shop's own page and in the news of a followed shop (ADR-099).

export const ShopPrice = named(
  "ShopPrice",
  "A shop's current price beside its product: the same price, with the same id, as in the comparison (FQ51; T2).",
  Type.Object({
    id: id("The price's id."),
    amount_xof: amountXof("The shop's ordinary retail price for one pack.", 1),
    confirmed_at: confirmedAt("the shop confirmed it"),
    expires_at: expiresAt(),
  }),
);

export const StorefrontProduct = named(
  "StorefrontProduct",
  "A product the shop has now, new and in stock: with its price while one counts, and without any when the shop hasn't said it in the last 24 hours (T2), never an old one. How many it has is never said (T10). Its page is the comparison's (`compareDailyPrices`).",
  Type.Object({ variant: CatalogVariantSummary, price: opt(ShopPrice) }),
);

// The shop's own prices (M08; ADR-045: its followed, active, new registrations).

export const PriceNotCurrentReason = named(
  "PriceNotCurrentReason",
  "Why buyers don't see this price now, the first that applies: product_unavailable (Mes produits says it's out of stock: changed there); never_priced; expired (24 hours passed since the shop last said something of it here); unavailable (it said so here, less than 24 hours ago); withdrawn (by Studio's check, less than 24 hours after its confirmation); no_free_unit (the branch counts this pack's stock and has none free).",
  Type.Enum(["product_unavailable", "never_priced", "expired", "unavailable", "withdrawn", "no_free_unit"]),
);

export const PriceWithdrawalReason = named(
  "PriceWithdrawalReason",
  "What Studio's check at the counter found (S05): a different amount was asked, or the product wasn't there.",
  Type.Enum(["different_amount", "unavailable"]),
);

export const PriceWithdrawal = named(
  "PriceWithdrawal",
  "Mon Bro withdrew the last price confirmed: it left buyers' pages at once, and the shop may confirm one again now (FQ120). It stays on the line until the shop next says something of it, so the shop learns why even once the 24 hours have passed. Reservations made keep theirs (T72). The operator's note is never here.",
  Type.Object({ reason: PriceWithdrawalReason, withdrawn_at: instant("When it was withdrawn.") }),
);

export const PriceAvailability = named(
  "PriceAvailability",
  "What the shop said of a line in its price list: in_stock, at an amount, or unavailable. Mes produits' own availability is another thing: it answers requests (cat §5.1).",
  Type.Enum(["in_stock", "unavailable"]),
);

/** What the shop last said of a line's price, whatever else the line shows (`BranchPrice`, `BranchProductPrice`). */
export const branchPriceFields = {
  version: Type.Integer({
    minimum: 0,
    description:
      "The line's version, sent back to confirm it (`expected_version`): 0 until its first price, then as `DailyPrice.version`.",
  }),
  availability: opt(PriceAvailability),
  amount_xof: opt(amountXof("The last amount confirmed, kept once it no longer counts, to confirm again.", 1)),
  confirmed_at: opt(confirmedAt("the shop last confirmed the price or said it was unavailable, kept once it expired")),
  expires_at: opt(expiresAt()),
  current: Type.Boolean({ description: "Whether the price counts now, for this line." }),
  not_current_reason: opt(PriceNotCurrentReason),
  withdrawal: opt(PriceWithdrawal),
};

export const BranchPrice = named(
  "BranchPrice",
  "One line of the shop's list: a pack it registered new that Le Prix du Jour follows, with the last the shop said of it: `availability`, `amount_xof`, `confirmed_at` and `expires_at` come together, from its first price on.",
  Type.Object({ variant: CatalogVariantSummary, ...branchPriceFields }),
);

export const PricesHiddenReason = named(
  "PricesHiddenReason",
  "Why none of the branch's prices reaches buyers now, whatever its lines say, the first that applies: branch_suspended (the branch or its merchant); not_permitted (its verification doesn't allow retail prices); zone_closed (its zone or its locality); prices_off (Le Prix du Jour is off there); branch_not_published (it was added since the shop's file was sent, and its own check isn't approved yet: FQ146).",
  Type.Enum(["prices_off", "not_permitted", "branch_suspended", "zone_closed", "branch_not_published"]),
);

export const BranchPriceList = named(
  "BranchPriceList",
  "A page of the branch's price list, by the pack's title, then id.",
  Type.Object({
    branch: BranchRef,
    hidden_reason: opt(PricesHiddenReason),
    items: Type.Array(BranchPrice),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    server_time: serverTime(),
  }),
);

export const BranchPriceInStock = named(
  "BranchPriceInStock",
  "In stock at this amount now, for 24 hours. The amount is sent even if it hasn't changed (T2).",
  input({
    availability: Type.Literal("in_stock"),
    variant_id: id("The line's pack."),
    expected_version: Type.Integer({
      minimum: 0,
      description: "The line's version, as read: 0 for a first price. Another one refuses this row alone (T54).",
    }),
    amount_xof: amountXof("The shop's ordinary price for one pack.", 1),
  }),
);
export const BranchPriceUnavailable = named(
  "BranchPriceUnavailable",
  "Not in stock now: its price leaves buyers' pages at once, and its last amount stays in this list. Mes produits doesn't change, so requests still come.",
  input({
    availability: Type.Literal("unavailable"),
    variant_id: id("The line's pack."),
    expected_version: Type.Integer({
      minimum: 1,
      description: "The line's version, as read. A line never priced has nothing to take down.",
    }),
  }),
);
export const BranchPriceChange = tagged("BranchPriceChange", "What the shop says of one line now.", "availability", [
  BranchPriceInStock,
  BranchPriceUnavailable,
]);

export const BranchPriceConfirmation = named(
  "BranchPriceConfirmation",
  "Confirm the lines the staff member chose, and no other (spec §6: per-row confirmation). One `Idempotency-Key` for all of them; one pack twice answers INVALID_REQUEST naming `prices`.",
  input({ prices: Type.Array(BranchPriceChange, { minItems: 1, maxItems: 50, uniqueItems: true }) }),
);

export const BranchPriceConfirmed = named(
  "BranchPriceConfirmed",
  "The line says what was sent, at a new version, from the server's time. `price.current` says whether buyers see it: not while Mes produits says the product is out of stock, nor with no free unit.",
  Type.Object({ outcome: Type.Literal("confirmed"), variant_id: id(), price: BranchPrice }),
);
export const BranchPriceRefusal = named(
  "BranchPriceRefusal",
  "Why a row changed nothing: version_conflict (someone else changed the line since it was read); not_followed (Le Prix du Jour doesn't follow the pack); not_registered (the branch has no active, new registration of it in Mes produits).",
  Type.Enum(["version_conflict", "not_followed", "not_registered"]),
);
export const BranchPriceRefused = named(
  "BranchPriceRefused",
  "The row changed nothing. `price` is the line as it is now, absent once the pack has left the list.",
  Type.Object({
    outcome: Type.Literal("refused"),
    variant_id: id(),
    reason: BranchPriceRefusal,
    price: opt(BranchPrice),
  }),
);
export const BranchPriceResult = tagged("BranchPriceResult", "One row's result, in the order sent.", "outcome", [
  BranchPriceConfirmed,
  BranchPriceRefused,
]);

export const BranchPriceResults = named(
  "BranchPriceResults",
  "The rows' results, in the order sent: a refused row stops no other. Every row confirmed has the same `confirmed_at`.",
  Type.Object({
    branch: BranchRef,
    results: Type.Array(BranchPriceResult),
    server_time: serverTime(),
  }),
);

// The packs Le Prix du Jour follows, as Studio reads them (S02; cat §9.3; ADR-090).

export const DailyPackGap = named(
  "DailyPackGap",
  "Something an entry lacks to be compared shop to shop (cat §9.1): attribute (one its category requires, in `attribute_key`); model_or_size (branded, with neither a model nor a net content); size (generic, without a net content); new_condition (it isn't sold new: FQ108); unpublished (never published, or archived).",
  Type.Object({
    kind: Type.Enum(["attribute", "model_or_size", "size", "new_condition", "unpublished"]),
    attribute_key: opt(Type.String({ description: "With attribute: the schema's key." })),
  }),
);

export const StudioDailyPack = named(
  "StudioDailyPack",
  "A variant in Le Prix du Jour: whether it's followed, and what it lacks to be.",
  Type.Object({
    followed: Type.Boolean(),
    followed_since: opt(instant("With `followed`: since when.")),
    followed_by: opt(
      Type.Enum(["studio", "shop"], {
        description:
          "With `followed`: studio (`followDailyPack`) or shop (the first price a shop gave it, `saveBranchProduct`; ADR-090). A shop's start doesn't move the entry's `version`: it changes nothing an operator is editing.",
      }),
    ),
    stopped_at: opt(
      instant(
        "Not followed since Studio stopped it: when. Shops can't give it a price until Studio follows it again. Absent on one never followed: a shop's first price follows it.",
      ),
    ),
    gaps: Type.Array(DailyPackGap, { description: "Empty when it can be followed, or is." }),
  }),
);

export const DailyPackUse = named(
  "DailyPackUse",
  "What rests on a followed pack now, in counts only: never a shop, a buyer or a target (T8, T9). A count is absent until the part of Le Prix du Jour that it counts exists. A preview shows them, and applying it compares none but the registrations: the others change all day.",
  Type.Object({
    registrations: count("Active, new registrations of it: the shops whose list holds it."),
    prices: opt(count("Prices that count now.")),
    price_inquiries: opt(count("Buyers' open price requests.")),
    price_alerts: opt(count("Buyers' active alerts.")),
  }),
);
