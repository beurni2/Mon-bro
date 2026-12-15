// A branch's stock: one physical ledger per branch, variant and condition (spec §9, §26; M11; T22, T23;
// ADR-052: a used unit is never counted, offered or reserved as new).
// Every unit is counted once: on hand is free stock, plus ordinary reservations drawn from it, plus
// the units in Plan d’offre pools. Every movement is a reasoned, idempotent stock_move, and free
// stock never goes below zero. A Plan d’achat has no pool.
import Type from "typebox";

import { count, id, input, instant, noteText, page, VariantRef, version } from "../common.ts";
import { named, opt, tagged } from "../registry.ts";
import { ItemCondition } from "./catalog.ts";

export const StockCounts = named(
  "StockCounts",
  "A branch's counts for one variant (spec §9). `on_hand` is `free` + `reserved` + `pooled`.",
  Type.Object({
    on_hand: count("Physical units in the branch."),
    free: count("Units no one has: what a reservation or a new Plan d’offre can take."),
    reserved: count("Units held for ordinary reservations, until handover or release."),
    pooled: count(
      "Units in Plan d’offre pools, open or closed, until handover or release: paid, held and available places together (spec §9). Zero until Stage 4.",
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
  "Units received: free and on hand rise together.",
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
  "Units sold over the counter outside Mon Bro: free and on hand fall together, from free stock only.",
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
  "An inventory count: on hand becomes the number counted, and free moves by the difference, computed after the lock (T54). It always carries the version the count started from: if any movement of units on hand landed since, it answers VERSION_CONFLICT and changes nothing (T22). A reservation's reserve or release moves none, so it never stops a count.",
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
  "Units found broken or missing (spec §9, physical exceptions), with what happened.",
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
  "A stock movement a branch records (M11), by its reason, on the line of its variant in its `condition`, new when left out (ADR-052). In Stage 1 nothing is reserved or pooled yet, so a movement that would take free stock below zero answers STOCK_CONFLICT and records nothing. How a discrepancy or a count against promised units is recorded (spec §9: record it, pause new allocations, involve operations, never cancel a promise silently) is settled with Stage 2's reservations, before any unit can be promised.",
  "reason",
  [StockReceipt, StockShelfSale, StockCount, StockDiscrepancy],
);

export const StockMovementReason = named(
  "StockMovementReason",
  "Why stock moved. A branch records received, shelf_sale, count and discrepancy; a variant merge records merge_out on the duplicate's line and merge_in on the target's, one pair per branch (spec §19); a buyer's reservation records reserve, from free to reserved, and release, back to free when it's cancelled or lapses, once each (spec §9, §14; A05). Pools and handovers add their own reasons later.",
  Type.Enum(["received", "shelf_sale", "count", "discrepancy", "merge_out", "merge_in", "reserve", "release"]),
);

export const StockMovement = named(
  "StockMovement",
  "One movement of the ledger, never edited (T22). Its deltas add up: `on_hand_delta` is the sum of the other three.",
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
    counts_after: StockCounts,
    version_after: version("The line's version after it."),
    note: opt(Type.String()),
    recorded_by: Type.Object({
      source: Type.Enum(["branch", "studio", "reservation"], {
        description:
          "studio for a merge; reservation for a reserve or a release, which names no one: never the buyer (FQ48).",
      }),
      grant_id: opt(id("With branch: the staff grant it was recorded under.")),
      display_name: opt(Type.String({ description: "With branch, if the person has a name." })),
    }),
    recorded_at: instant("When it was recorded."),
  }),
);

export const StockMovementPage = page(
  "StockMovementPage",
  "A page of a branch's movements, newest first.",
  StockMovement,
);
