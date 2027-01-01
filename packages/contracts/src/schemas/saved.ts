// What a buyer keeps of Le Prix du Jour and their purchases (B25, B26, B27; spec §20; ux §15, §16; T45, T46;
// A12, A13): a price alert, a favourite and Mes économies. None holds a unit or asks a shop anything,
// and each is its buyer's alone: no shop, Studio page or log reads an alert's target (T8).
import Type from "typebox";

import {
  amountXof,
  BranchRef,
  count,
  cursor,
  id,
  input,
  instant,
  serverTime,
  timedPage,
  version,
  ZoneRef,
} from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { CatalogVariantSummary } from "./catalog.ts";
import { OfferProduct } from "./intents.ts";
import { chosenZones } from "./price-inquiries.ts";
import { countedUntil, DailyPrice, DailyPriceShop } from "./prices.ts";
import { branchStanding, CategoryRef, StorefrontPhoto } from "./pro.ts";

// Alerts (B25; FQ112, FQ113).

const target = () => amountXof("The price to wait for, for one pack: reached at or under it.", 1);
const watchedZones = () =>
  chosenZones("The zones to watch, as the comparison showed them. One that isn't open answers ZONE_NOT_ACTIVE.");

export const PriceAlertCreate = named(
  "PriceAlertCreate",
  "Watch one pack's price in these zones, for 30 days (FQ112, FQ113).",
  input({ variant_id: id("The followed pack."), target_xof: target(), zone_ids: watchedZones() }),
);

export const PriceAlertUpdate = named(
  "PriceAlertUpdate",
  "Change an alert: each field sent replaces what it says.",
  input(
    {
      target_xof: opt(target()),
      zone_ids: opt(watchedZones()),
      paused: opt(Type.Boolean({ description: "true pauses it, false watches again. Its 30 days go on." })),
      renew: opt(
        Type.Literal(true, {
          description: "30 days from now, by the server's clock, watching again if it was paused.",
        }),
      ),
    },
    { minProperties: 1 },
  ),
);

export const PriceAlertState = named(
  "PriceAlertState",
  "As of this read (T1), the first that applies. not_followed: Le Prix du Jour no longer follows the pack; expired: its 30 days have passed, until it's renewed; paused by the buyer; active: watching.",
  Type.Enum(["active", "paused", "expired", "not_followed"]),
);

export const PriceAlert = named(
  "PriceAlert",
  "A price alert, for its buyer alone (T8). It holds no unit and asks no shop (A12).",
  Type.Object({
    id: id(),
    version: version(),
    variant: CatalogVariantSummary,
    target_xof: target(),
    zones: Type.Array(ZoneRef),
    state: PriceAlertState,
    expires_at: instant("When it stops watching, unless renewed."),
    reached: opt(DailyPrice),
  }),
);

export const PriceAlertList = named(
  "PriceAlertList",
  "All the buyer's alerts, those reached first, then the last made first, then id. `reached` is the lowest price at or under the target that counts now in the alert's zones, with its shop and time, and is only on an active one: once that price expires, it's gone (T2).",
  Type.Object({
    items: Type.Array(PriceAlert),
    limit: count("How many alerts a buyer may keep (FQ113): expired and paused ones count."),
    server_time: serverTime(),
  }),
);

export const PriceAlertResult = named(
  "PriceAlertResult",
  "The alert as the command left it.",
  Type.Object({ alert: PriceAlert, server_time: serverTime() }),
);

// Favourites (B26).

export const FavouritePackCreate = named(
  "FavouritePackCreate",
  "Keep a pack of Le Prix du Jour.",
  input({ type: Type.Literal("pack"), variant_id: id("The followed pack.") }),
);
export const FavouriteShopCreate = named(
  "FavouriteShopCreate",
  "Keep a shop: that's following it (ADR-099).",
  input({ type: Type.Literal("shop"), public_id: id("Its storefront's public id (T16).") }),
);
export const FavouriteCreate = tagged("FavouriteCreate", "Keep a pack or a shop in Favoris.", "type", [
  FavouritePackCreate,
  FavouriteShopCreate,
]);

const kept = { id: id("The favourite's id, to remove it."), saved_at: instant("When it was kept.") };

export const FavouritePack = named(
  "FavouritePack",
  "A pack kept, with what it is now in Mes zones: its lowest current price, or none.",
  Type.Object({
    type: Type.Literal("pack"),
    ...kept,
    variant: CatalogVariantSummary,
    followed: Type.Boolean({ description: "False: Le Prix du Jour no longer follows it, so it has no price." }),
    shops: count("Branches of Mes zones with a current price for it."),
    lowest: opt(DailyPrice),
    counted_until: countedUntil,
  }),
);
export const FavouriteShop = named(
  "FavouriteShop",
  "A shop kept, which is a shop followed (ADR-099), as its public page names it. One that takes no buyers now stays, `closed`: the buyer alone takes it off.",
  Type.Object({
    type: Type.Literal("shop"),
    ...kept,
    shop: DailyPriceShop,
    standing: branchStanding(),
    categories: opt(
      Type.Array(CategoryRef, { description: "What it sells, by name. Always sent; optional until the app reads it." }),
    ),
    photo: opt(StorefrontPhoto),
  }),
);
export const Favourite = tagged("Favourite", "A pack or a shop the buyer keeps: it holds nothing (A12).", "type", [
  FavouritePack,
  FavouriteShop,
]);

export const FavouriteResult = named(
  "FavouriteResult",
  "What was kept, as it is now.",
  Type.Object({ favourite: Favourite, server_time: serverTime() }),
);

export const FavouritePage = timedPage(
  "FavouritePage",
  "What the buyer keeps, the last kept first, then id.",
  Favourite,
);

// Mes économies (B27; T45; FQ109).

export const SavingReference = named(
  "SavingReference",
  "What the saving is measured against: the lowest price that counted at another merchant's shop when the buyer reserved, for the same pack, new, kept with the reservation (FQ109; T45). Of a Plan d'offre, that's when its one price was set and became theirs, not when they joined. Never a budget.",
  Type.Object({
    shop: DailyPriceShop,
    amount_xof: amountXof("That shop's price for one pack.", 1),
    total_xof: amountXof("The same for the quantity collected.", 1),
    confirmed_at: instant("When that shop had confirmed it."),
  }),
);

export const Saving = named(
  "Saving",
  "A purchase collected, and what it proves was saved. Without a reference, it's listed and stays out of the total (spec §20).",
  Type.Object({
    purchase_id: id(),
    product: OfferProduct,
    quantity: Type.Integer({ minimum: 1 }),
    branch: BranchRef,
    paid_xof: amountXof(
      "What was paid when it was collected, fees included: a plan's final price for all its pieces, never what was paid online above it (T45). A sum given back since doesn't lower it.",
    ),
    collected_at: instant("When it was collected."),
    simulated: opt(
      Type.Boolean({
        description:
          "With a purchase from a Plan d'offre alone: whether what was paid online was the simulated partner's money, shown with « Simulation — aucun argent réel » (T44; ADR-009).",
      }),
    ),
    reference: opt(SavingReference),
    saved_xof: opt(
      amountXof(
        "With `reference`: its total less what was paid, or 0 when that isn't more. And 0 once `refunded_xof` is there, a part of what was paid as the whole: money comes back of a product returned or never received, and that purchase saved nothing (A13; spec §20). 0 too, without `refunded_xof`, once that's decided of a payment the partner took back, before the decision or before its refund could leave. Never negative.",
      ),
    ),
    refunded_xof: opt(
      amountXof(
        "What came back of `paid_xof` since it was collected, once the partner confirmed it, over all its refunds (A13, T34): never a price difference, nor anything else paid above the final price.",
        1,
      ),
    ),
    corrected_at: opt(instant("With `refunded_xof`: when it was last corrected, once for each refund (T45).")),
  }),
);

export const Savings = named(
  "Savings",
  "Mes économies, for the buyer alone: the total proved, then each purchase collected, the last first, then id.",
  Type.Object({
    total_xof: Type.Integer({
      minimum: 0,
      description:
        "The sum of `saved_xof` over every purchase, not this page's alone, so it may pass one amount's bound; but for those with `simulated: true`, since nobody saved real money there (T44, T45). In whole F CFA.",
    }),
    items: Type.Array(Saving),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    server_time: serverTime(),
  }),
);
