// Mes boutiques (the founder, 31 December 2026; ADR-099, FQ163; docs/plans/stage-6-boutiques.md): the shops of a buyer's
// zones, the news of those they follow, and what a shop reads of its audience. A shop's own page is
// `getPublicStorefront`; following one is `saveFavourite`, no longer following it `removeFavourite`, and the shops
// followed `listMyFavourites` with `type=shop`.
import Type from "typebox";

import { id, MOST_ZONES, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import * as s from "../schemas/shops.ts";

export const SHOP_OPERATIONS: readonly Operation[] = [
  {
    id: "listStorefronts",
    method: "get",
    path: "/v1/storefronts",
    summary: "List the shops of these zones",
    description:
      "« Les boutiques »: the shops whose page guests can open and that take buyers now, in the zones asked (T17). The app reads them once, then searches the names and filters by category on the phone, as it does Le Prix du Jour's packs: at once, without a connection and without any model (T68). The same for everyone, signed in or not (T9, T73): whether the buyer follows one is `listMyFavourites`'s to say. Public (T19).",
    public: true,
    query: Type.Object({
      zone_id: Type.Array(id(), {
        minItems: 1,
        maxItems: MOST_ZONES,
        uniqueItems: true,
        description:
          "The zones to look in, once each: `zone_id=…&zone_id=…`. The buyer's Mes zones, with any added for this visit; nothing is saved (T17). One that isn't open, or doesn't exist, has no shop.",
      }),
      ...pageQuery,
    }),
    ok: { status: 200, json: s.StorefrontCardPage },
  },
  {
    id: "recordStorefrontVisit",
    method: "post",
    path: "/v1/storefronts/{public_id}/visits",
    summary: "Count a visit to a shop",
    description:
      "Once each time someone opens the shop's page, or one of its products from there or from its news: one more in the day's total its shop reads (`getShopAudience`), and nothing else (ADR-099; T16). Nothing of who, of where from or of which product is kept, a guest's or a buyer's alike; the shop's own staff, signed in, aren't counted. Nobody waits for it, and once counted it's never sent again. Without a token, the visitor is a guest; one that isn't live any more answers UNAUTHENTICATED and counts nothing, so the app renews its session and sends it once more. An unknown or unpublished `public_id` answers NOT_FOUND (T7). Public.",
    public: true,
    body: s.StorefrontVisit,
    ok: { status: 204 },
    errors: ["UNAUTHENTICATED"],
  },
  {
    id: "listMyShopNews",
    method: "get",
    path: "/v1/me/shop-news",
    summary: "List what the followed shops did",
    description:
      "« Actualités », for the signed-in buyer: a price lowered, a new product, one back in stock, a new Plan d'offre, of the shops they follow, each with what it is now (T2, T46). The server makes it from what shops do anyway: none writes it, confirming an unchanged price makes none, and a price raised to be cut makes none (FQ163). It names no other buyer, and no shop learns who read it.",
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: s.ShopNewsPage },
  },
  {
    id: "getShopAudience",
    method: "get",
    path: "/v1/branches/{branch_id}/audience",
    summary: "Read a branch's audience",
    description:
      "« Mon audience », for the merchant's owner or the branch's manager (`manage_branches`): how many follow it, and this month's new followers, visits and products opened. Totals alone: no name, no zone, no list, no ranking (T9; ADR-099).",
    ok: { status: 200, json: s.ShopAudience },
    errors: ["FORBIDDEN"],
  },
];
