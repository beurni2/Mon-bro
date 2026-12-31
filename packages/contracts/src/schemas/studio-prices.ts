// Studio's checks of sampled prices (S05 / Prix du Jour; spec §19, §35; FQ118, FQ119, FQ120, FQ121): each
// day the server draws a few current prices per open locality, a person asks at the counter, and
// records what they found. A price that isn't honoured leaves Le Prix du Jour in the same command.
// No other shop's price is here, and nothing of a buyer.
import Type from "typebox";

import { amountXof, count, cursor, id, input, instant, noteText, serverTime, version, ZoneRef } from "../common.ts";
import { named, opt } from "../registry.ts";
import { CatalogVariantSummary } from "./catalog.ts";
import { PickupPlace } from "./pro.ts";
import { Operator } from "./studio.ts";

export const PriceCheckOutcome = named(
  "PriceCheckOutcome",
  "What was found at the counter: honoured (« Prix respecté »); different_amount (« Prix différent »); unavailable (« Produit indisponible »). A shop found closed gets none.",
  Type.Enum(["honoured", "different_amount", "unavailable"]),
);

export const StudioPriceCheckResult = named(
  "StudioPriceCheckResult",
  "The result recorded, on the price that was drawn. The shop reads the outcome as the reason of a withdrawal, never the note.",
  Type.Object({
    outcome: PriceCheckOutcome,
    note: opt(Type.String({ description: "The operator's note, for Studio alone." })),
    price_withdrawn: Type.Boolean({
      description:
        "Whether recording it took the price down: true for a price not honoured that was still the shop's (`StudioPriceCheck.current` until then). False when it was honoured, or when the shop had changed it since, its 24 hours had ended or another check had taken it down: nothing was left to take down.",
    }),
    by: Operator,
    recorded_at: instant("When it was recorded, by the server's clock (T1)."),
  }),
);

export const StudioCheckedShop = named(
  "StudioCheckedShop",
  "The branch whose price is checked, by the id its page in Studio takes.",
  Type.Object({ branch_id: id(), name: Type.String({ description: "The branch's name." }), zone: ZoneRef }),
);

const drawn = {
  id: id(),
  variant: CatalogVariantSummary,
  shop: StudioCheckedShop,
  amount_xof: amountXof("The price drawn, for one pack.", 1),
  confirmed_at: instant("When the shop had confirmed it."),
  expires_at: instant(
    "Its 24 hours' end. It leaves the day's list then, unchecked and uncounted (FQ118), or a day after the draw while the shop has confirmed the same amount again since.",
  ),
};

export const StudioPriceCheckSummary = named(
  "StudioPriceCheckSummary",
  "A price drawn to be checked, or checked.",
  Type.Object({ ...drawn, outcome: opt(PriceCheckOutcome), recorded_at: opt(instant("With `outcome`.")) }),
);

export const StudioPriceCheckPage = named(
  "StudioPriceCheckPage",
  "The prices to check today, by zone, shop and pack, or those checked, the last first; then id. With the figure of the last 30 days (spec §35), of every zone.",
  Type.Object({
    items: Type.Array(StudioPriceCheckSummary),
    honoured: count("Prices honoured, of the last 30 days' checks."),
    different_amount: count("Prices asked at another amount: with `honoured`, the prices checked."),
    unavailable: count("Products that weren't there, counted apart."),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    server_time: serverTime(),
  }),
);

export const StudioPriceCheck = named(
  "StudioPriceCheck",
  "One price to check, with where to go (S05).",
  Type.Object({
    ...drawn,
    place: PickupPlace,
    current: Type.Boolean({
      description:
        "Whether the amount drawn is still the shop's last word on this price, within its 24 hours: what a result that isn't honoured takes down. True too when it confirmed the same amount again since, and while buyers don't read it for another reason (no free unit, the product marked out of stock in Mes produits, its pack no longer compared, the shop's prices not shown). False once its price says another amount or that the product is unavailable, once its 24 hours ended, or once a check took it down. A visit made before can still be recorded.",
    }),
    result: opt(StudioPriceCheckResult),
    server_time: serverTime(),
  }),
);

export const PriceCheckRecord = named(
  "PriceCheckRecord",
  "What was found at the counter.",
  input({
    outcome: PriceCheckOutcome,
    note: opt(noteText(500, "For Studio alone: never shown to the shop.")),
  }),
);

export const StudioPriceDrop = named(
  "StudioPriceDrop",
  "A price a shop cut by more than half, most often a zero forgotten: its followers don't read that it was lowered until an administrator shows it (ADR-099, FQ163). The price itself is the shop's, and buyers read it in Le Prix du Jour meanwhile.",
  Type.Object({
    id: id("The price's."),
    version: version(
      "The amount's, for `showStudioPriceDrop`'s `If-Match`: a price confirmed again unchanged keeps it, another amount has another.",
    ),
    variant: CatalogVariantSummary,
    shop: StudioCheckedShop,
    before_xof: amountXof("What it's lowered from, as its followers would read it (`ShopNews`).", 1),
    amount_xof: amountXof("What the shop asks now, for one pack.", 1),
    lowered_at: instant("When the shop confirmed that amount first."),
    expires_at: instant("Its 24 hours' end, moved each time the shop confirms it again. It leaves the list then."),
  }),
);

export const StudioPriceDropPage = named(
  "StudioPriceDropPage",
  "The price drops to look at, the last lowered first; then id.",
  Type.Object({
    items: Type.Array(StudioPriceDrop),
    next_cursor: opt(cursor("The next page's cursor; absent on the last page.")),
    server_time: serverTime(),
  }),
);
