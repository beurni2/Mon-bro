// A branch's stock, for Espace Pro (spec §9, §18, §26; M11; docs/plans/stage-1-app-pro-catalog-stock.md):
// its lines and their history, the movements it records, and one variant of the catalog by its id (its
// products come from Mes produits, src/api/products.ts, docs/plans/simple-count.md; a missing one
// proposed is src/api/proposals.ts). Every merchant command names its branch (T20): a stock movement
// in its path; the server checks the caller's grant and capability there again. Each command takes the
// screen's held key, the same for every retry of one action (T54), and the line's version, so it never
// lands behind one it didn't see (T22).
import { commandHeaders } from "./commands.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isVariant,
  isStockMovement,
  isStockMovementPage,
  isStockPage,
  type MovementBody,
  type MovementPageBody,
  type StockLineBody,
  type StockPageBody,
  type VariantBody,
} from "./shapes.ts";

/** `GET /v1/catalog/variants/{id}`: one variant, merged or archived ones included. */
export const variantQuery = (send: Send, variantId: string) => async (): Promise<Fetched<VariantBody>> => {
  const answer = await fetched(
    send,
    { method: "GET", path: "/v1/catalog/variants/{variant_id}", params: { variant_id: variantId } },
    isVariant,
  );
  if (answer.data.id !== variantId) throw new FailureError({ kind: "unavailable" });
  return answer;
};

/** The condition a stock line holds its units in (ADR-052): a branch may hold a variant new and used,
 * each its own line. */
export type LineCondition = "new" | "used";

/** A stock line, field by field as the app reads it (a whitelist, as src/api/proposals.ts
 * `ownProposal`): a field the server adds later stays out of the cache, and so off the phone. */
export type OwnLine = {
  variant: { id: string; label: string };
  condition: LineCondition;
  /** `uncovered`: the units reservations hold that the branch no longer has, kept only above zero. */
  counts: { on_hand: number; free: number; reserved: number; pooled: number; uncovered?: number };
  version: number;
  updated_at: string;
};

const ownCounts = (counts: StockLineBody["counts"]): OwnLine["counts"] => ({
  on_hand: counts.on_hand,
  free: counts.free,
  reserved: counts.reserved,
  pooled: counts.pooled,
  ...(counts.uncovered ? { uncovered: counts.uncovered } : {}),
});

export const ownLine = (line: StockLineBody): OwnLine => ({
  variant: { id: line.variant.id, label: line.variant.label },
  condition: line.condition,
  counts: ownCounts(line.counts),
  version: line.version,
  updated_at: line.updated_at,
});

/** Why it moved. A Plan d'offre has three (Stage 6): `pool`, set aside when it's published; `allot`, one for each buyer
 * once it succeeds; `unpool`, what's left given back when it ends. */
export type MovementReason = MovementBody["reason"];

/** A movement, field by field as the app reads it: who recorded it by name alone, never the grant. A
 * reservation's hold and release (the api lane's slice 5) name no one: never the buyer (FQ48). Its
 * handover (the api lane's slice 6) is the branch's own, by the person who confirmed it. */
export type OwnMovement = {
  id: string;
  variant: { id: string; label: string };
  condition: LineCondition;
  reason: MovementReason;
  on_hand_delta: number;
  /** What a reservation holds (+), releases or hands over (−); 0 for the branch's other movements. */
  reserved_delta: number;
  /** What a Plan d'offre sets aside (+), gives its buyers or gives back (−); 0 for every other movement. */
  pooled_delta: number;
  counts_after: OwnLine["counts"];
  version_after: number;
  note?: string;
  recorded_by: { source: "branch" | "studio" | "reservation" | "campaign"; display_name?: string };
  /** The branch's own plan whose units moved: its buyers' movements are said together (src/pro/stockHistory.ts). */
  campaign_id?: string;
  recorded_at: string;
};

export const ownMovement = (movement: MovementBody): OwnMovement => ({
  id: movement.id,
  variant: { id: movement.variant.id, label: movement.variant.label },
  condition: movement.condition,
  reason: movement.reason,
  on_hand_delta: movement.on_hand_delta,
  reserved_delta: movement.reserved_delta,
  pooled_delta: movement.pooled_delta,
  counts_after: ownCounts(movement.counts_after),
  version_after: movement.version_after,
  ...(movement.note === undefined ? {} : { note: movement.note }),
  // A person's name only on a branch's own movement (the contract says it comes "with branch"):
  // a reservation's hold or release names no one, whatever an answer carries (T9, FQ48).
  recorded_by: {
    source: movement.recorded_by.source,
    ...(movement.recorded_by.source !== "branch" || movement.recorded_by.display_name === undefined
      ? {}
      : { display_name: movement.recorded_by.display_name }),
  },
  ...(movement.campaign_id === undefined ? {} : { campaign_id: movement.campaign_id }),
  recorded_at: movement.recorded_at,
});

/** The most a branch's stock is read in one go: a pilot shop holds far fewer lines. */
const MOST_PAGES = 10;

/** `GET /v1/branches/{id}/stock`: every page of the branch's lines, in the server's order (by label,
 * then new before used). All of them, since a product of the branch's with no line here reads « pas
 * encore compté » (M11). */
export const stockQuery = (send: Send, branchId: string) => async (): Promise<Fetched<{ items: OwnLine[] }>> => {
  const items: OwnLine[] = [];
  let cursor: string | undefined;
  let at: string | null = null;
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const answer: Fetched<StockPageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/stock",
        params: { branch_id: branchId },
        query: { limit: 100, ...(cursor ? { cursor } : {}) },
      },
      isStockPage,
    );
    at ??= answer.at;
    items.push(...answer.data.items.map(ownLine));
    cursor = answer.data.next_cursor;
    if (!cursor) break;
  }
  return { data: { items }, at };
};

/** One variant's line at the branch in one condition, or null if the branch doesn't count it yet. */
export const lineQuery =
  (send: Send, branchId: string, variantId: string, condition: LineCondition) =>
  async (): Promise<Fetched<OwnLine | null>> => {
    const answer: Fetched<StockPageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/stock",
        params: { branch_id: branchId },
        query: { variant_id: variantId, condition, limit: 1 },
      },
      isStockPage,
    );
    const line = answer.data.items.find((one) => one.variant.id === variantId && one.condition === condition);
    return { data: line ? ownLine(line) : null, at: answer.at };
  };

/** One page of a line's movements, and where the older ones start; absent, there are none. */
export type MovementPage = { items: OwnMovement[]; next_cursor?: string };

/** `GET /v1/branches/{id}/stock-movements` for one line (a variant in one condition), newest first, 50 at a time:
 * the last ones, or those older than a page already read (`cursor`). */
export const movementsQuery =
  (send: Send, branchId: string, variantId: string, condition: LineCondition, cursor?: string) =>
  async (): Promise<Fetched<MovementPage>> => {
    const answer: Fetched<MovementPageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/stock-movements",
        params: { branch_id: branchId },
        query: { variant_id: variantId, condition, limit: 50, ...(cursor === undefined ? {} : { cursor }) },
      },
      isStockMovementPage,
    );
    const { items, next_cursor: next } = answer.data;
    return { data: { items: items.map(ownMovement), ...(next == null ? {} : { next_cursor: next }) }, at: answer.at };
  };

/** A movement a branch records (M11): a count sets on hand to the number counted; a discrepancy
 * takes units found broken or missing, with what happened. Both carry the line's version, and its
 * condition, always (left out, the server would take it as new). */
export type MovementCreate =
  | {
      reason: "count";
      variant_id: string;
      condition: LineCondition;
      counted_on_hand: number;
      expected_version: number;
      note?: string;
    }
  | {
      reason: "discrepancy";
      variant_id: string;
      condition: LineCondition;
      quantity: number;
      expected_version: number;
      note: string;
    };

/** `POST /v1/branches/{id}/stock-movements`, idempotent. */
export const recordMovement = async (
  send: Send,
  key: string,
  branchId: string,
  body: MovementCreate,
): Promise<Fetched<OwnMovement>> => {
  const answer: Fetched<MovementBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/stock-movements",
      params: { branch_id: branchId },
      body,
      headers: commandHeaders(key),
    },
    isStockMovement,
  );
  return { data: ownMovement(answer.data), at: answer.at };
};
