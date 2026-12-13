// The shared catalog and a branch's stock, for Espace Pro (spec §9, §18, §26; M07, M11;
// docs/plans/stage-1-app-pro-catalog-stock.md): the search for an exact product and pack, a missing
// product proposed from a branch and its review, the branch's stock lines and their history, and the
// movements a branch records. Every merchant command names its branch (T20): the proposal in its
// body, a stock movement in its path; the server checks the caller's grant and capability there
// again. Each command takes the screen's held key, the same for every retry of one action (T54), and
// a stock movement the line's version, so it never lands behind one it didn't see (T22).
import { commandHeaders } from "./commands.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isCatalogProposal,
  isVariant,
  isCatalogProposalPage,
  isStockMovement,
  isStockMovementPage,
  isStockPage,
  isVariantPage,
  type MovementBody,
  type MovementPageBody,
  type ProposalBody,
  type ProposalPageBody,
  type StockLineBody,
  type StockPageBody,
  type VariantBody,
  type VariantPageBody,
} from "./shapes.ts";

/** The fewest characters a search sends: one letter matches too much to help. */
export const MIN_SEARCH = 2;

/** `GET /v1/catalog/variants`: the active variants matching the words, best match first. */
export const variantsQuery = (send: Send, words: string) => (): Promise<Fetched<VariantPageBody>> =>
  fetched(send, { method: "GET", path: "/v1/catalog/variants", query: { q: words, limit: 20 } }, isVariantPage);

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

/** A proposal as the app keeps it: its photos by id alone. A photo's address in an answer is signed
 * and short-lived, like a branch's (src/api/pro.ts `ownBranch`), so it is kept nowhere. */
export type OwnProposal = Omit<ProposalBody, "photos"> & { photos: { id: string }[] };

/** The answer's proposal, field by field as the app reads it (a whitelist, as `ownBranch`): a field
 * the server adds later stays out of the cache, and so off the phone. */
function ownProposal(proposal: ProposalBody): OwnProposal {
  const { proposed, branch } = proposal;
  const pack = proposed.pack;
  return {
    id: proposal.id,
    branch: {
      id: branch.id,
      merchant_id: branch.merchant_id,
      name: branch.name,
      zone: { id: branch.zone.id, name: branch.zone.name },
    },
    proposed: {
      category_id: proposed.category_id,
      product_name: proposed.product_name,
      ...(proposed.brand === undefined ? {} : { brand: proposed.brand }),
      ...(proposed.grade === undefined ? {} : { grade: proposed.grade }),
      pack: {
        count: pack.count,
        ...(pack.container === undefined ? {} : { container: pack.container }),
        ...(pack.size === undefined ? {} : { size: { value: pack.size.value, unit: pack.size.unit } }),
      },
      specs: proposed.specs.map((spec) => ({ key: spec.key, label: spec.label, value: spec.value })),
    },
    photos: proposal.photos.map((photo) => ({ id: photo.id })),
    status: proposal.status,
    ...(proposal.variant === undefined ? {} : { variant: { id: proposal.variant.id, label: proposal.variant.label } }),
    ...(proposal.reason === undefined ? {} : { reason: proposal.reason }),
    created_at: proposal.created_at,
    ...(proposal.decided_at === undefined ? {} : { decided_at: proposal.decided_at }),
  };
}

/** `GET /v1/merchants/{id}/catalog-proposals`: the proposals made from the caller's branches,
 * newest first (the first 50: a pilot shop proposes a few). */
export const proposalsQuery =
  (send: Send, merchantId: string) => async (): Promise<Fetched<{ items: OwnProposal[] }>> => {
    const answer: Fetched<ProposalPageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/merchants/{merchant_id}/catalog-proposals",
        params: { merchant_id: merchantId },
        query: { limit: 50 },
      },
      isCatalogProposalPage,
    );
    return { data: { items: answer.data.items.map(ownProposal) }, at: answer.at };
  };

/** What a shop proposes: a missing product, from one of its branches (M07). */
export type ProposalCreate = {
  branch_id: string;
  proposed: {
    category_id: string;
    product_name: string;
    brand?: string;
    pack: { count: number; container?: string; size?: { value: number; unit: "g" | "kg" | "ml" | "l" } };
    specs: { key: string; label: string; value: string }[];
  };
  photo_upload_ids?: string[];
};

/** `POST /v1/catalog/proposals`, idempotent. */
export async function proposeVariant(send: Send, key: string, body: ProposalCreate): Promise<Fetched<OwnProposal>> {
  const answer: Fetched<ProposalBody> = await fetched(
    send,
    { method: "POST", path: "/v1/catalog/proposals", body, headers: commandHeaders(key) },
    isCatalogProposal,
  );
  return { data: ownProposal(answer.data), at: answer.at };
}

/** The condition a stock line holds its units in (ADR-052): a branch may hold a variant new and used,
 * each its own line. */
export type LineCondition = "new" | "used";

/** A stock line, field by field as the app reads it (a whitelist, as `ownProposal`): a field the
 * server adds later stays out of the cache, and so off the phone. */
export type OwnLine = {
  variant: { id: string; label: string };
  condition: LineCondition;
  counts: { on_hand: number; free: number; reserved: number; pooled: number };
  version: number;
  updated_at: string;
};

const ownCounts = (counts: OwnLine["counts"]): OwnLine["counts"] => ({
  on_hand: counts.on_hand,
  free: counts.free,
  reserved: counts.reserved,
  pooled: counts.pooled,
});

export const ownLine = (line: StockLineBody): OwnLine => ({
  variant: { id: line.variant.id, label: line.variant.label },
  condition: line.condition,
  counts: ownCounts(line.counts),
  version: line.version,
  updated_at: line.updated_at,
});

/** A movement, field by field as the app reads it: who recorded it by name alone, never the grant. */
export type OwnMovement = {
  id: string;
  variant: { id: string; label: string };
  condition: LineCondition;
  reason: MovementBody["reason"];
  on_hand_delta: number;
  counts_after: OwnLine["counts"];
  version_after: number;
  note?: string;
  recorded_by: { source: "branch" | "studio"; display_name?: string };
  recorded_at: string;
};

export const ownMovement = (movement: MovementBody): OwnMovement => ({
  id: movement.id,
  variant: { id: movement.variant.id, label: movement.variant.label },
  condition: movement.condition,
  reason: movement.reason,
  on_hand_delta: movement.on_hand_delta,
  counts_after: ownCounts(movement.counts_after),
  version_after: movement.version_after,
  ...(movement.note === undefined ? {} : { note: movement.note }),
  recorded_by: {
    source: movement.recorded_by.source,
    ...(movement.recorded_by.display_name === undefined ? {} : { display_name: movement.recorded_by.display_name }),
  },
  recorded_at: movement.recorded_at,
});

/** `GET /v1/branches/{id}/stock`: the branch's lines, by label (the first 100: a pilot shop's
 * articles fit; a line past them opens by `lineQuery`). */
export const stockQuery = (send: Send, branchId: string) => async (): Promise<Fetched<{ items: OwnLine[] }>> => {
  const answer: Fetched<StockPageBody> = await fetched(
    send,
    { method: "GET", path: "/v1/branches/{branch_id}/stock", params: { branch_id: branchId }, query: { limit: 100 } },
    isStockPage,
  );
  return { data: { items: answer.data.items.map(ownLine) }, at: answer.at };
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

/** `GET /v1/branches/{id}/stock-movements` for one line (a variant in one condition), newest first
 * (the last 50). */
export const movementsQuery =
  (send: Send, branchId: string, variantId: string, condition: LineCondition) =>
  async (): Promise<Fetched<{ items: OwnMovement[] }>> => {
    const answer: Fetched<MovementPageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/stock-movements",
        params: { branch_id: branchId },
        query: { variant_id: variantId, condition, limit: 50 },
      },
      isStockMovementPage,
    );
    return { data: { items: answer.data.items.map(ownMovement) }, at: answer.at };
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
