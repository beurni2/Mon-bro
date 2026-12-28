// A branch's stock: one physical ledger per branch, variant and condition (spec §9, §26; M11; T22, T23;
// ADR-052: a used unit is never counted, offered or reserved as new).
// Every unit is counted once: on hand is free stock, plus ordinary reservations drawn from it, plus
// the units in Plan d’offre pools, less any promised units a count or a discrepancy didn't find (spec
// §9, physical exceptions: `uncovered`). Every movement is a reasoned, idempotent stock_move, and free
// stock never goes below zero. A Plan d’achat has no pool.
import Type from "typebox";

import { count, id, input, instant, noteText, page, VariantRef, version } from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { ItemCondition } from "./catalog.ts";

export const StockCounts = named(
  "StockCounts",
  "A branch's counts for one variant (spec §9). `on_hand` + `uncovered` is `free` + `reserved` + `pooled`.",
  Type.Object({
    on_hand: count("Physical units in the branch."),
    free: count(
      "Units no one has: what a reservation or a new Plan d’offre can take. Zero while any unit is uncovered.",
    ),
    reserved: count(
      "Units held for reservations, until handover or release; those of a plan that succeeded, once its buyers' purchases are made (ADR-078).",
    ),
    pooled: count(
      "« Dont 30 pour un Plan d’offre »: units set aside when a plan was published: paid, held and available places together (spec §9). Once it's decided or cancelled, each goes to its buyer's reservation or back to free, and is counted here until then, a moment.",
    ),
    uncovered: opt(
      count(
        "Given only while above zero. Units reservations (or pools) hold that the branch doesn't have: a count or a discrepancy found fewer than were promised (spec §9, physical exceptions). The promises stand: each reservation can still be collected at its terms or cancelled, and reads `stock_exception` for its buyer while operations follow up. Free stock is zero meanwhile, so nothing new is reserved from the line. Units received, a merge's units arriving, and the release of the line's reservations cover them first, before free stock rises; a count sets both from what it finds.",
      ),
    ),
  }),
);

export const StockLine = named(
  "StockLine",
  "One variant's stock at a branch, in one condition (ADR-052).",
  Type.Object({
    variant: VariantRef,
    condition: ItemCondition,
    counts: StockCounts,
    version: version(
      "The line's version: every movement raises it. A count sends it back as `expected_version`, so a count never overwrites a movement it didn't see.",
    ),
    updated_at: instant("When the last movement was recorded."),
  }),
);

export const StockPage = page(
  "StockPage",
  "A page of a branch's stock lines, by variant label, then condition (new first).",
  StockLine,
);

const variantId = () => id("The variant moved: an active variant. A merged or archived one answers STATE_CONFLICT.");
/** The line's condition (ADR-052): new when left out, as every Stage 1 line is. */
const condition = () => opt(ItemCondition);
const note = (description: string) => noteText(300, description);
const units = () => Type.Integer({ minimum: 1, maximum: 1_000_000, description: "Whole units." });
const expectedVersion = (description: string) => Type.Integer({ minimum: 0, description });
const QUEUED =
  "The line's version this movement was recorded against: a movement queued offline sends it, and one that would land behind a count it didn't see answers VERSION_CONFLICT with the current version, for the person to confirm, instead of being applied twice. 0 for a line that didn't exist.";

export const StockReceipt = named(
  "StockReceipt",
  "Units received: on hand rises; they cover the line's uncovered units first, then free stock rises.",
  input({
    reason: Type.Literal("received"),
    variant_id: variantId(),
    condition: condition(),
    quantity: units(),
    expected_version: opt(expectedVersion(QUEUED)),
    note: opt(note("A note for the branch's history.")),
  }),
);

export const StockShelfSale = named(
  "StockShelfSale",
  "Units sold over the counter outside Mon Bro: free and on hand fall together, from free stock only (spec §9: only units no one was promised). Past free stock, STOCK_CONFLICT with the free stock, zero while any unit is uncovered.",
  input({
    reason: Type.Literal("shelf_sale"),
    variant_id: variantId(),
    condition: condition(),
    quantity: units(),
    expected_version: opt(expectedVersion(QUEUED)),
    note: opt(note("A note for the branch's history.")),
  }),
);

export const StockCount = named(
  "StockCount",
  "An inventory count: on hand becomes the number counted, computed after the lock (T54). What reservations and pools hold comes first: free stock is what's left beyond them, and any promised unit the count didn't find is `uncovered` (spec §9); a count that finds enough leaves none. It always carries the version the count started from: if any movement of units on hand landed since, it answers VERSION_CONFLICT and changes nothing (T22). A reservation's reserve or release moves none, so it never stops a count.",
  input({
    reason: Type.Literal("count"),
    variant_id: variantId(),
    condition: condition(),
    counted_on_hand: Type.Integer({ minimum: 0, maximum: 1_000_000 }),
    expected_version: expectedVersion("The line's version when the count started; 0 for a line that didn't exist."),
    note: opt(note("A note for the branch's history.")),
  }),
);

export const StockDiscrepancy = named(
  "StockDiscrepancy",
  "Units found broken or missing (spec §9, physical exceptions), with what happened: on hand falls by them, from free stock first; past it, promised units, which stay promised and become `uncovered`, nothing cancelled. More than the units on hand answers STOCK_CONFLICT with the units on hand.",
  input({
    reason: Type.Literal("discrepancy"),
    variant_id: variantId(),
    condition: condition(),
    quantity: units(),
    expected_version: opt(expectedVersion(QUEUED)),
    note: note("What happened: required."),
  }),
);

export const StockMovementCreate = tagged(
  "StockMovementCreate",
  "A stock movement a branch records (M11), by its reason, on the line of its variant in its `condition`, new when left out (ADR-052). Free stock never goes below zero. A count or a discrepancy that finds fewer units than the line promises records what it found and leaves the promises it didn't find `uncovered` (spec §9: record it, pause new allocations, involve operations, never cancel a promise silently): free stock stays zero, so nothing new is reserved from the line, until units received, a count, or the release of the line's reservations cover them.",
  "reason",
  [StockReceipt, StockShelfSale, StockCount, StockDiscrepancy],
);

export const StockMovementReason = named(
  "StockMovementReason",
  "Why stock moved. A branch records received, shelf_sale, count and discrepancy; a variant merge records merge_out on the duplicate's line and merge_in on the target's, one pair per branch (spec §19); a buyer's reservation records reserve, from free to reserved, and release, when it's cancelled or lapses, once each, back to free, or, while units of the line are uncovered, covering them first: those units were never there to come back (spec §9, §14; A05); handover, when the counter hands a reservation's units to its buyer, once, from on hand and reserved together (spec §14; T25). Three move a Plan d'offre's units (T22, T23; `docs/plans/stage-6-api.md`): pool, from free to pooled, as many as its places, when it's published; allot, from pooled to reserved, one for each buyer, when it succeeds; unpool, what's left in the pool back to free, or covering uncovered units first, when it closes or is cancelled.",
  Type.Enum([
    "received",
    "shelf_sale",
    "count",
    "discrepancy",
    "merge_out",
    "merge_in",
    "reserve",
    "release",
    "handover",
    "pool",
    "allot",
    "unpool",
  ]),
);

export const StockMovement = named(
  "StockMovement",
  "One movement of the ledger, never edited (T22). Its deltas add up: `on_hand_delta` + `uncovered_delta` is `free_delta` + `reserved_delta` + `pooled_delta`.",
  Type.Object({
    id: id(),
    branch_id: id(),
    variant: VariantRef,
    condition: ItemCondition,
    reason: StockMovementReason,
    on_hand_delta: Type.Integer({ description: "The change to on hand." }),
    free_delta: Type.Integer({ description: "The change to free stock." }),
    reserved_delta: Type.Integer({ description: "The change to reserved stock." }),
    pooled_delta: Type.Integer({ description: "The change to pooled stock." }),
    uncovered_delta: opt(
      Type.Integer({
        description:
          "Given only when not zero: the change to the line's uncovered units (spec §9). Positive when a count or a discrepancy found fewer units than were promised; negative when units received, a merge's units, a count, or a reservation's release covered them.",
      }),
    ),
    counts_after: StockCounts,
    version_after: version("The line's version after it."),
    note: opt(Type.String()),
    recorded_by: Type.Object({
      source: Type.Enum(["branch", "studio", "reservation", "campaign"], {
        description:
          "studio for a merge; reservation for a reserve or a release, which names no one: never the buyer (FQ48); campaign for a Plan d'offre's own three, which name no one either, but the plan (`campaign_id`); branch for a handover, under the grant of the staff member who confirmed it at the counter.",
      }),
      grant_id: opt(id("With branch: the staff grant it was recorded under.")),
      display_name: opt(Type.String({ description: "With branch, if the person has a name." })),
    }),
    campaign_id: opt(id("With campaign: the plan whose units moved.")),
    recorded_at: instant("When it was recorded."),
  }),
);

export const StockMovementPage = page(
  "StockMovementPage",
  "A page of a branch's movements, newest first.",
  StockMovement,
);
