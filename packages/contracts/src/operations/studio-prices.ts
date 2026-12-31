// Studio's checks of sampled prices (S05 / Prix du Jour; spec §19, §35; FQ118 to FQ121). Built by Stage 3's
// slice 10 (docs/plans/stage-3-api.md section 12). Support reads; an administrator records. And the price drops too large
// to be said to a shop's followers before someone looks (ADR-099, FQ163; docs/plans/stage-6-boutiques.md).
import Type from "typebox";

import { pageQuery } from "../common.ts";
import type { Operation } from "../operation.ts";
import { opt } from "../registry.ts";
import * as c from "../schemas/studio-prices.ts";

export const STUDIO_PRICE_OPERATIONS: readonly Operation[] = [
  {
    id: "listStudioPriceChecks",
    method: "get",
    path: "/v1/studio/price-checks",
    summary: "List the prices to check, or checked",
    description:
      "The prices the server drew to be checked today, the same for whoever reads them, or those checked, with the last 30 days' figure (S05; spec §35; FQ118). One that left the day's list without a result (`expires_at`) is in neither, and isn't counted.",
    studioRoles: ["admin", "support"],
    query: Type.Object({
      state: opt(Type.Enum(["to_check", "checked"], { default: "to_check", description: "to_check unless asked." })),
      ...pageQuery,
    }),
    ok: { status: 200, json: c.StudioPriceCheckPage },
  },
  {
    id: "getStudioPriceCheck",
    method: "get",
    path: "/v1/studio/price-checks/{check_id}",
    summary: "Read a price to check",
    description:
      "One price drawn, with the shop's address and hours, whether it's still the shop's current one, and its result once recorded (S05).",
    studioRoles: ["admin", "support"],
    ok: { status: 200, json: c.StudioPriceCheck },
  },
  {
    id: "recordStudioPriceCheck",
    method: "post",
    path: "/v1/studio/price-checks/{check_id}/result",
    summary: "Record what a check found",
    description:
      "For an administrator (S05; FQ120, FQ121): the result is kept on the price that was drawn, even if the shop has changed it since or its 24 hours have ended. When it wasn't honoured and is still the shop's current one, the same command takes it down: it leaves buyers' pages at once, the shop reads the outcome and may confirm again, and the reservations made keep their price (T72). Nothing else follows by itself. Recorded once: a second result answers STATE_CONFLICT.",
    studioRoles: ["admin"],
    idempotent: true,
    body: c.PriceCheckRecord,
    ok: { status: 201, json: c.StudioPriceCheck },
    errors: ["STATE_CONFLICT"],
  },
  {
    id: "listStudioPriceDrops",
    method: "get",
    path: "/v1/studio/price-drops",
    summary: "List the price drops to look at",
    description:
      "The prices cut by more than half that nobody has shown yet (S05; ADR-099, FQ163), of every shop, for support and administrators. One leaves by itself once it's shown, once its price ends, changes or was taken down, once the shop has the product no more, or while the shop's prices reach no buyer; and fourteen days after it was lowered, when it's no news any more.",
    studioRoles: ["admin", "support"],
    query: Type.Object(pageQuery),
    ok: { status: 200, json: c.StudioPriceDropPage },
  },
  {
    id: "showStudioPriceDrop",
    method: "post",
    path: "/v1/studio/price-drops/{price_id}/publication",
    summary: "Show a price drop to the shop's followers",
    description:
      "For an administrator (S05; FQ121, FQ163), with the version of the drop they read: it isn't a mistake. The shop's followers read it from then on among the news, dated from when the shop lowered it, while its price counts. For that amount alone, whatever the shop confirms of it again. Nothing of the price changes, and the shop is told nothing. VERSION_CONFLICT once the shop asks another amount; STATE_CONFLICT once the drop isn't to look at any more.",
    studioRoles: ["admin"],
    idempotent: true,
    versioned: true,
    ok: { status: 201, json: c.StudioPriceDrop },
    errors: ["STATE_CONFLICT"],
  },
];
