// The catalog's and the stock's words (M07, M11; docs/plans/stage-1-app-pro-catalog-stock.md): a
// pack as the frames write it ("sac de 25 kg"), units with their figure kept on one line ("50
// unités", groups of three split by a narrow no-break space, as T48 writes amounts), a movement's
// reason and units, and a proposal's status. The words not in the frames come from the spec and are
// flagged in the PR. A line's stock is three numbers, « En boutique », « Réservés » and « Libres », a
// Plan d'offre's units among the second (FQ30; docs/plans/simple-products.md).
import { tp } from "../copy/index.ts";
import type { OwnMovement } from "../api/catalog.ts";
import type { ProposalBody, VariantBody } from "../api/shapes.ts";

const NNBSP = "\u202F";
const NBSP = "\u00A0";

type Pack = VariantBody["pack"];

/** 1 000 000 as "1 000 000", the groups split by a narrow no-break space. */
export const grouped = (n: number): string => String(n).replace(/\B(?=(?:\d{3})+$)/gu, NNBSP);

/** "50 unités", "1 unité": the figure and its word never part at a line's end. */
export const unitsWord = (n: number): string =>
  tp(Math.abs(n) <= 1 ? "stock.unit" : "stock.units", { n: grouped(Math.abs(n)) }).replace(" ", NBSP);

/** What's promised of a line's stock: buyers' reservations, and a Plan d'offre's units. */
export const promisedUnits = (counts: { reserved: number; pooled: number }): number => counts.reserved + counts.pooled;

/** The lines whose reservations hold units the branch no longer has first: they're the ones to settle.
 * The rest keep their order. */
export function settleFirst<Line extends { counts: { on_hand: number; uncovered?: number } }>(
  lines: readonly Line[],
): Line[] {
  const toSettle = (line: Line) => (line.counts.uncovered ?? 0) > 0;
  return [...lines.filter(toSettle), ...lines.filter((line) => !toSettle(line))];
}

/** A line's three numbers in one line, no figure parted from its word and no dot at a line's start:
 * « 50 en boutique · 35 réservés · 15 libres ». French counts 0 and 1 as singular. */
export function countsWord(counts: { on_hand: number; free: number; reserved: number; pooled: number }): string {
  const held = promisedUnits(counts);
  return [
    tp("stock.says.onHand", { n: grouped(counts.on_hand) }),
    tp(held < 2 ? "stock.says.reservedOne" : "stock.says.reservedMany", { n: grouped(held) }),
    tp(counts.free < 2 ? "stock.says.freeOne" : "stock.says.freeMany", { n: grouped(counts.free) }),
  ]
    .map((part) => part.replace(/ /gu, NBSP))
    .join(`${NBSP}· `);
}

/** A pack's amount as French writes it: "25 kg", "1,5 l". */
function sizeWord(size: NonNullable<Pack["size"]>): string {
  return `${String(size.value).replace(".", ",")}${NBSP}${size.unit}`;
}

/** What one saleable unit holds, as the frames write it: "sac de 25 kg", "25 kg", "6 × bouteille de
 * 1,5 l", "Lot de 6", "À l'unité". */
export function packWord(pack: Pack): string {
  const size = pack.size ? sizeWord(pack.size) : null;
  const single =
    pack.container && size
      ? tp("catalog.packOf", { container: pack.container, size })
      : (pack.container ?? size ?? null);
  if (pack.count <= 1) return single ?? tp("catalog.pack1");
  return single
    ? tp("catalog.packMany", { count: grouped(pack.count), single })
    : tp("catalog.packLot", { count: grouped(pack.count) });
}

/** The first letter up, for a value standing alone in a row ("Sac de 25 kg"). */
export const capitalized = (text: string): string => text.charAt(0).toLocaleUpperCase("fr") + text.slice(1);

/** A variant as its card is headed: its product with its brand or grade ("Riz parfumé · Marque du
 * Marché"), and under it its specs, then its pack ("Grain long · sac de 25 kg"), as F23 of handoff 4's
 * part 6 writes them; a single item with no pack to name says none. */
export function variantHead(variant: Pick<VariantBody, "product_name" | "brand" | "grade" | "pack" | "specs">): {
  title: string;
  line: string;
} {
  const { pack } = variant;
  const named = pack.count > 1 || pack.container !== undefined || pack.size !== undefined;
  const line = [...variant.specs.map((spec) => spec.value), ...(named ? [packWord(pack)] : [])].filter(Boolean);
  return {
    title: [variant.product_name, variant.brand ?? variant.grade].filter(Boolean).join(" · "),
    line: capitalized(line.join(" · ")),
  };
}

export type ProposalStatus = ProposalBody["status"];
export const proposalStatusWord = (status: ProposalStatus): string => tp(`catalog.status.${status}`);

/** A movement's reason in words; a line's first count says so (F37). */
export function movementWord(movement: Pick<OwnMovement, "reason" | "version_after">): string {
  if (movement.reason === "count" && movement.version_after === 1) return tp("stock.reason.countFirst");
  return tp(`stock.reason.${movement.reason}`);
}

/** What a reservation moved, in words: part 6's R02 says what became of the units, no sign. */
const movedWord = (moved: "reserve" | "release" | "handover", n: number): string =>
  tp(`stock.moved.${moved}${n < 2 ? "One" : "Many"}`, { n: grouped(n) }).replace(" ", NBSP);

/** A movement's units (R02): what a reservation held, released or handed over ("2 unités réservées");
 * what a line's first count found, or a count that changed nothing ("50 unités"); else the change
 * it made on the shelf, signed ("+2 unités", "−2 unités"). */
export function movementUnits(
  movement: Pick<OwnMovement, "reason" | "on_hand_delta" | "reserved_delta" | "counts_after" | "version_after">,
): string {
  const { reason, on_hand_delta: delta } = movement;
  if (reason === "reserve" || reason === "release") return movedWord(reason, Math.abs(movement.reserved_delta));
  if (reason === "handover") return movedWord(reason, Math.abs(delta));
  if (reason === "count" && (movement.version_after === 1 || delta === 0))
    return unitsWord(movement.counts_after.on_hand);
  const units = unitsWord(delta);
  return delta < 0 ? tp("stock.removed", { units }) : tp("stock.added", { units });
}

/** Who recorded a movement: the person's name if they have one, else the branch, Mon Bro's team for a
 * merge, or Mon Bro for a reservation's hold and release (never the buyer, FQ48). */
export function recordedBy(movement: Pick<OwnMovement, "recorded_by">): string {
  if (movement.recorded_by.source === "studio") return tp("stock.byStudio");
  if (movement.recorded_by.source === "reservation") return tp("stock.byReservation");
  return movement.recorded_by.display_name ?? tp("stock.byBranch");
}
