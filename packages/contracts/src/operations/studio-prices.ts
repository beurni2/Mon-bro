// Studio's checks of sampled prices (S05 / Prix du Jour; spec §19, §35; FQ118 to FQ121). Built by Stage 3's
// slice 10 (docs/plans/stage-3-api.md section 12). Support reads; an administrator records.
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
];
