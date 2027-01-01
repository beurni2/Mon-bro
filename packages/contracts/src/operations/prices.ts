// Le Prix du Jour's operations (B04, B10, B11, B31, M04, M08; spec §6, §28; cat §9; T1, T2, T19): two
// public reads for the buyer, whose zones the caller names, and the shop's price list with its
// confirmation. A shop's page has its prices in `getPublicStorefront`, Studio the packs followed in
// `studio-catalog.ts`.
import Type from "typebox";

import { id, MOST_ZONES, pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as p from "../schemas/prices.ts";

const zoneIds = () =>
  Type.Array(id(), {
    minItems: 1,
    maxItems: MOST_ZONES,
    uniqueItems: true,
    description:
      "The zones to compare in, once each: `zone_id=…&zone_id=…`. The buyer's Mes zones, with any added for this search; nothing is saved (T17). One that isn't open, or doesn't exist, has no price.",
  });

export const PRICE_OPERATIONS: readonly Operation[] = [
  {
    id: "listDailyProducts",
    method: "get",
    path: "/v1/daily-prices",
    summary: "List the packs Le Prix du Jour follows",
    description:
      "The followed packs of the categories offered, with their lowest current price in the zones asked (B10; Accueil's first ones, B04; spec §6; cat §9.1): those with a price first, then by title. A pack with none is listed without a price. Prices are the shops' own, confirmed less than 24 hours ago by the server's clock (T1, T2); never a private answer, an offer or a campaign (T11, T66; FQ51). Public (T19).",
    public: true,
    query: Type.Object({
      zone_id: zoneIds(),
      q: opt(
        Type.String({
          minLength: 1,
          maxLength: 100,
          description:
            "Words of its title, brand or model, or of its family's name, as `searchCatalog` reads them, so « smartphone » finds every smartphone followed.",
        }),
      ),
      category_id: opt(id("Only this category and its subcategories.")),
      ...pageQuery,
    }),
    ok: { status: 200, json: p.DailyProductPage },
  },
  {
    id: "compareDailyPrices",
    method: "get",
    path: "/v1/daily-prices/{variant_id}",
    summary: "Compare a pack's prices",
    description:
      "One exact pack's current prices in the zones asked, with their count and range (B11; spec §6; T2, T4, T64; A06, CAT-07), and what each shop says of it in its own words, with its own photos (ADR-092, ADR-104). A pack Le Prix du Jour doesn't follow, an archived one and one merged into another answer with `followed` false and no price; one never published answers NOT_FOUND. Public (T19).",
    public: true,
    query: Type.Object({ zone_id: zoneIds() }),
    ok: { status: 200, json: p.DailyPriceComparison },
  },
  {
    id: "listBranchPrices",
    method: "get",
    path: "/v1/branches/{branch_id}/prices",
    summary: "Read a branch's price list",
    description:
      "The followed packs the branch registered new, active, each with the last price it confirmed and whether buyers see it now (M08; cat §9.2; ADR-045). For its staff holding `confirm_prices`; a colleague there without it gets FORBIDDEN, and another branch's list answers NOT_FOUND (T7, T20).",
    query: Type.Object({ ...pageQuery }),
    ok: { status: 200, json: p.BranchPriceList },
    errors: ["FORBIDDEN"],
  },
  {
    id: "confirmBranchPrices",
    method: "post",
    path: "/v1/branches/{branch_id}/prices",
    summary: "Confirm a branch's prices",
    description:
      "For staff there holding `confirm_prices`: says of each line chosen that it's in stock at an amount, or that it isn't in stock now, from the server's time (M08; spec §6; T1, T2). A price confirmed counts for 24 hours, whatever the amount was before, unless Mes produits says the product is out of stock or the branch has no free unit of it: `price.current` says so. Each row is confirmed or refused on its own (cat §12.1), and a line not sent doesn't change. When none of the branch's prices can reach buyers (`hidden_reason`), nothing is written: STATE_CONFLICT.",
    idempotent: true,
    body: p.BranchPriceConfirmation,
    ok: { status: 201, json: p.BranchPriceResults },
    errors: ["FORBIDDEN", "STATE_CONFLICT"],
  },
];
