// Alerts, favourites and Mes économies (B25, B26, B27; spec §20, §28; ux §15, §16; T8, T45, T46, T54; A12, A13),
// each for its signed-in buyer alone. Built by Stage 3's slices 7, 8 and 9 (docs/plans/stage-3-api.md
// sections 10 and 11).
import Type from "typebox";

import { id, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as v from "../schemas/saved.ts";

export const SAVED_OPERATIONS: readonly Operation[] = [
  {
    id: "listMyPriceAlerts",
    method: "get",
    path: "/v1/me/price-alerts",
    summary: "List the buyer's price alerts",
    description:
      "All of them in one answer (B25), each with the price that reached its target, while that price counts (T2). Reading them asks no shop anything.",
    ok: { status: 200, json: v.PriceAlertList },
  },
  {
    id: "createPriceAlert",
    method: "post",
    path: "/v1/me/price-alerts",
    summary: "Create a price alert",
    description:
      "For a signed-in buyer (B25; spec §20): watches one followed pack in these zones for 30 days (FQ112, FQ113). It holds nothing and asks no shop (A12), and no shop ever reads the target (T8). A price already at or under it reaches it at once. A pack that isn't followed answers NOT_FOLLOWED; one that already has an alert, or a list already full (`limit`), STATE_CONFLICT.",
    idempotent: true,
    body: v.PriceAlertCreate,
    ok: { status: 201, json: v.PriceAlertResult },
    errors: ["NOT_FOLLOWED", "STATE_CONFLICT", "ZONE_NOT_ACTIVE"],
  },
  {
    id: "updatePriceAlert",
    method: "patch",
    path: "/v1/me/price-alerts/{alert_id}",
    summary: "Change, pause or renew a price alert",
    description:
      "For its buyer (B25): another target or other zones, a pause, or 30 days from now. Renewing or watching again a pack that's no longer followed answers NOT_FOLLOWED.",
    versioned: true,
    body: v.PriceAlertUpdate,
    ok: { status: 200, json: v.PriceAlertResult },
    errors: ["NOT_FOLLOWED", "ZONE_NOT_ACTIVE"],
  },
  {
    id: "deletePriceAlert",
    method: "delete",
    path: "/v1/me/price-alerts/{alert_id}",
    summary: "Delete a price alert",
    description:
      "For its buyer (B25): it stops watching and leaves the list. One already deleted, or another buyer's, answers NOT_FOUND (T7), so sending it again changes nothing more.",
    ok: { status: 204 },
  },
  {
    id: "listMyFavourites",
    method: "get",
    path: "/v1/me/favourites",
    summary: "List the buyer's favourites",
    description:
      "The packs and the shops the buyer keeps (B26; spec §20), each as it is now: a pack's lowest current price in Mes zones, or none (T2); a shop as its public page says it. With `type`, the packs alone (« Favoris »), or the shops alone, which are the ones the buyer follows (« Mes boutiques »; ADR-099). With `variant_id` or `public_id`, that one alone, for a page to say whether it's kept. The packs merged into one show once.",
    query: Type.Object({
      type: opt(Type.Enum(["pack", "shop"], { description: "Only the packs, or only the shops. Left out, both." })),
      variant_id: opt(id("Only this pack.")),
      public_id: opt(id("Only this shop, by its storefront's public id.")),
      ...pageQuery,
    }),
    ok: { status: 200, json: v.FavouritePage },
  },
  {
    id: "saveFavourite",
    method: "post",
    path: "/v1/me/favourites",
    summary: "Keep a pack, or follow a shop",
    description:
      "For a signed-in buyer (B26). Keeping a shop is following it (ADR-099): its news then shows in « Mes boutiques », it opens nothing of the buyer's to the shop, and changes none of their zones (T17). Once each, so keeping it again answers the one already kept. It holds nothing and asks no shop (A12). A pack that isn't followed answers NOT_FOLLOWED; a shop without a published page, NOT_FOUND naming `public_id` (T7).",
    idempotent: true,
    body: v.FavouriteCreate,
    ok: { status: 201, json: v.FavouriteResult },
    errors: ["NOT_FOLLOWED"],
  },
  {
    id: "removeFavourite",
    method: "delete",
    path: "/v1/me/favourites/{favourite_id}",
    summary: "Remove a favourite",
    description:
      "For its buyer (B26). It takes with it any other favourite of a pack merged into this one, so it doesn't come back. One already removed, or another buyer's, answers NOT_FOUND (T7): either way it isn't kept, so sending it again changes nothing more.",
    ok: { status: 204 },
  },
  {
    id: "getMySavings",
    method: "get",
    path: "/v1/me/savings",
    summary: "Read Mes économies",
    description:
      "For the signed-in buyer alone (B27; spec §20; T45): what each collected purchase saved against the lowest price that counted at another shop when they reserved, the same pack, new, fees included (FQ109). A purchase without that reference is listed and stays out of the total. A budget is never the reference, and nothing negative is shown.",
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: v.Savings },
  },
];
