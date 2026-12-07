// A branch's stock: one physical ledger per branch and variant (spec §9, §26; M11; T22, T23).
// Every unit is counted once: on hand is free stock, plus ordinary reservations drawn from it, plus
// the units in open Plan d’offre pools. Every movement is a reasoned, idempotent stock_move, and
// free stock never goes below zero. A Plan d’achat has no pool.
import Type from "typebox";

import { count, displayText, id, input, instant, page, VariantRef } from "../common.ts";
import { named, opt, tagged } from "../registry.ts";

export const StockCounts = named(
  "StockCounts",
  "A branch's counts for one variant (spec §9). `on_hand` is `free` + `reserved` + `pooled`.",
  Type.Object({
    on_hand: count("Physical units in the branch."),
    free: count("Units no one has: what a reservation or a new Plan d’offre can take."),
    reserved: count("Units held for ordinary reservations, until handover or release."),
    pooled: count("Units in open Plan d’offre pools: paid, held and available places together."),
  }),
);

export const StockLine = named(
  "StockLine",
  "One variant's stock at a branch.",
  Type.Object({
    variant: VariantRef,
    counts: StockCounts,
    updated_at: instant("When the last movement was recorded."),
  }),
);

export const StockPage = page("StockPage", "A page of a branch's stock lines, by variant label.", StockLine);

const variantId = () => id("The variant moved.");
const note = (description: string) => displayText(300, description);

export const StockReceipt = named(
  "StockReceipt",
  "Units received: free and on hand rise together.",
  input({
    reason: Type.Literal("received"),
    variant_id: variantId(),
    quantity: Type.Integer({ minimum: 1, maximum: 100_000 }),
    note: opt(note("A note for the branch's history.")),
  }),
);

export const StockShelfSale = named(
  "StockShelfSale",
  "Units sold over the counter outside Mon Bro: free and on hand fall together, from free stock only.",
  input({
    reason: Type.Literal("shelf_sale"),
    variant_id: variantId(),
    quantity: Type.Integer({ minimum: 1, maximum: 100_000 }),
    note: opt(note("A note for the branch's history.")),
  }),
);

export const StockCount = named(
  "StockCount",
  "An inventory count: on hand becomes the number counted, and free moves by the difference, computed after the lock (T54). A count below what's reserved and pooled is refused with STOCK_CONFLICT: it's a discrepancy for operations (spec §9).",
  input({
    reason: Type.Literal("count"),
    variant_id: variantId(),
    counted_on_hand: Type.Integer({ minimum: 0, maximum: 100_000 }),
    note: opt(note("A note for the branch's history.")),
  }),
);

export const StockDiscrepancy = named(
  "StockDiscrepancy",
  "Units found broken or missing (spec §9, physical exceptions): taken from free stock only. When free stock can't cover it, it's refused with STOCK_CONFLICT and goes to operations, never silently cancelling a promise.",
  input({
    reason: Type.Literal("discrepancy"),
    variant_id: variantId(),
    quantity: Type.Integer({ minimum: 1, maximum: 100_000 }),
    note: note("What happened: required."),
  }),
);

export const StockMovementCreate = tagged(
  "StockMovementCreate",
  "A stock movement a branch records (M11), by its reason.",
  "reason",
  [StockReceipt, StockShelfSale, StockCount, StockDiscrepancy],
);

export const StockMovementReason = named(
  "StockMovementReason",
  "Why stock moved. A branch records the first four; reservations, pools and handovers move stock through their own commands from Stage 2 on, and appear here with their own reasons then.",
  Type.Enum(["received", "shelf_sale", "count", "discrepancy"]),
);

export const StockMovement = named(
  "StockMovement",
  "One movement of the ledger, never edited (T22).",
  Type.Object({
    id: id(),
    branch_id: id(),
    variant: VariantRef,
    reason: StockMovementReason,
    on_hand_delta: Type.Integer({ description: "The change to on hand." }),
    free_delta: Type.Integer({ description: "The change to free stock." }),
    counts_after: StockCounts,
    note: opt(Type.String()),
    recorded_by: Type.Object({
      grant_id: id("The staff grant it was recorded under."),
      display_name: opt(Type.String({ description: "Absent until the person gives a name." })),
    }),
    recorded_at: instant("When it was recorded."),
  }),
);

export const StockMovementPage = page(
  "StockMovementPage",
  "A page of a branch's movements, newest first.",
  StockMovement,
);
