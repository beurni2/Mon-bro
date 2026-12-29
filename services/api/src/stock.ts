// A branch's stock (the contract's listBranchStock, recordStockMovement and listStockMovements; spec
// §9, §18; M11; T6, T7, T20, T22, T23, T24, T54; docs/plans/stage-1-stock.md).
//
// The branch's staff read its lines and their history (`decide`'s `branch.read`: the owner, and
// anyone whose grant is at that branch); whoever holds `adjust_stock` there (the owner, a manager)
// records a movement, through the ledger (./stock-ledger.ts), as one command (T54): the receipt; the
// branch; the variant shared, then what the branch registered of it when units are counted or arrive, then the line
// locked; the clock; the policy; the line's reservations past
// their deadline released (./reservation-holds.ts); then the movement. A line reads the units such a
// reservation still holds as its release will give them back (T1): covering the line's uncovered units
// first, then free.
//
// Spec §9's physical exceptions (docs/plans/stage-2-stock-exceptions.md): a count or a discrepancy that
// finds fewer units than the line promises takes free stock to zero and leaves the rest of the promises
// uncovered, every reservation kept; receipts cover them first; a shelf sale takes free stock only.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person, StaffRole } from "./authz/actor.ts";
import { CAPABILITIES_BY_ROLE } from "./authz/capabilities.ts";
import { type By, lockRegistration, namedEntries, stockConditionAllowed, stockSays } from "./branch-products.ts";
import { idempotencyKey, requestHash, runCommand, type Outcome, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import { allowed, branchFacts, type Refused } from "./pro.ts";
import { lapsedUnits, releaseLapsed } from "./reservation-holds.ts";
import { send } from "./respond.ts";
import {
  countedSince,
  covering,
  lockLine,
  lockVariants,
  move,
  movedOnHandSince,
  ON_HAND_MAX,
  type Condition,
  type Counts,
  type Line,
  type Movement,
  type Reason,
  type Recorder,
} from "./stock-ledger.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

/** A line's counts as the contract's StockCounts: `uncovered` only while units are (spec §9). */
const counts = (row: Counts): Record<string, number> => ({
  on_hand: row.on_hand,
  free: row.free,
  reserved: row.reserved,
  pooled: row.pooled,
  ...(row.uncovered > 0 ? { uncovered: row.uncovered } : {}),
});

// ---- Reading.

interface LineRow extends Counts {
  variant_id: string;
  label: string;
  condition: Condition;
  version: number;
  updated_us: string;
}

/** A line as the branch's staff read it (the contract's StockLine). */
function lineOf(row: LineRow): Record<string, unknown> {
  return {
    variant: { id: row.variant_id, label: row.label },
    condition: row.condition,
    counts: counts(row),
    version: row.version,
    updated_at: contractInstant(fromMicros(row.updated_us) ?? 0n),
  };
}

/** The branch's facts, and the caller as the policy judges them for reading it. */
async function mayRead(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  branchId: string,
): Promise<{ readonly person: Person; readonly now: ServerNow } | Refused> {
  const facts = await branchFacts(tx, branchId);
  if (facts === null) return { refusal: "NOT_FOUND" };
  return allowed(deps, tx, request, { action: "branch.read", branch: facts });
}

/** A stock page's cursor: the last line's variant id and condition (ADR-052). */
const lineCursor = (row: { variant_id: string; condition: Condition }): string => `${row.variant_id}:${row.condition}`;

/** The line a cursor names, or null when it isn't one. A bare variant id (before ADR-052) is its new line. */
function cursorLine(cursor: string): { variantId: string; condition: Condition } | null {
  const [variantId = "", condition = "new", ...rest] = cursor.split(":");
  if (!ID.test(variantId) || rest.length > 0 || (condition !== "new" && condition !== "used")) return null;
  return { variantId, condition };
}

/**
 * The lines `rest` selects, as they read at `now`: a fragment after `WHERE`, on the line `s` and its variant `v`, then any
 * order and limit. What lapsed reservations hold comes back as their release will give it: covering first, then free.
 */
function stockRows(tx: postgres.TransactionSql, now: ServerNow, rest: postgres.PendingQuery<postgres.Row[]>) {
  const lapsed = lapsedUnits(
    tx,
    { branch: tx`s.branch_id`, variant: tx`s.variant_id`, condition: tx`s.condition` },
    pgInstant(now.epochMicroseconds),
  );
  return tx<LineRow[]>`
    SELECT s.variant_id, v.label, s.condition, s.on_hand, s.free + l.units - LEAST(l.units, s.uncovered) AS free,
           s.reserved - l.units AS reserved, s.pooled, s.uncovered - LEAST(l.units, s.uncovered) AS uncovered,
           s.version, (EXTRACT(EPOCH FROM s.updated_at) * 1000000)::int8::text AS updated_us
    FROM app.branch_stock s JOIN app.variant v ON v.id = s.variant_id
    CROSS JOIN LATERAL (SELECT ${lapsed} AS units) AS l
    WHERE ${rest}
  `;
}

/** A line's count beside its product (the contract's BranchProductStock). */
export interface StockSaid extends Record<string, unknown> {
  readonly counts: Record<string, number>;
  readonly version: number;
}

/** What names a line among a branch's: its variant and its condition. */
export const lineKey = (variantId: string, condition: Condition): string => `${variantId} ${condition}`;

/** The branch's counts of these variants, by `lineKey`: none for a line no movement was ever recorded of. */
export async function stockSaid(
  tx: postgres.TransactionSql,
  branchId: string,
  variantIds: readonly string[],
  now: ServerNow,
): Promise<Map<string, StockSaid>> {
  const rows = await stockRows(
    tx,
    now,
    tx`s.branch_id = ${branchId} AND s.variant_id = ANY(${variantIds as string[]}) AND s.version >= 1`,
  );
  return new Map(
    rows.map((row) => [lineKey(row.variant_id, row.condition), { counts: counts(row), version: row.version }]),
  );
}

/**
 * A branch's lines (listBranchStock; M11), by variant label in French order, then by variant id, then
 * by condition, new first (ADR-052). A line shows while its variant is active, or while it holds
 * units or promises them (on hand or uncovered, spec §9): a merged duplicate's emptied line goes, its
 * history stays, and an archived variant's line stays while a reservation it can't cover holds. The
 * cursor names the last line.
 */
export async function listBranchStock(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const query = request.query as { variant_id?: string; condition?: Condition; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayRead(deps, tx, request, branchId);
    if ("refusal" in who) return who;
    const shown = tx`s.branch_id = ${branchId} AND s.version >= 1 AND (v.status = 'active' OR s.on_hand + s.uncovered > 0)`;
    let after: { label: string; id: string; condition: Condition } | null = null;
    if (query.cursor !== undefined) {
      const line = cursorLine(query.cursor);
      if (line === null) return { invalid: "cursor" };
      const [from] = await tx<{ label: string }[]>`
        SELECT v.label FROM app.branch_stock s JOIN app.variant v ON v.id = s.variant_id
        WHERE ${shown} AND s.variant_id = ${line.variantId} AND s.condition = ${line.condition}
      `;
      if (!from) return { invalid: "cursor" };
      after = { label: from.label, id: line.variantId, condition: line.condition };
    }
    const rows = await stockRows(
      tx,
      who.now,
      tx`${shown}
        AND (${query.variant_id === undefined} OR s.variant_id = ${query.variant_id ?? ""})
        AND (${query.condition === undefined} OR s.condition = ${query.condition ?? "new"})
        AND (${after === null}
             OR (v.label COLLATE app.fr, v.id, s.condition)
                > (${after?.label ?? ""} COLLATE app.fr, ${after?.id ?? ""}::text, ${after?.condition ?? "new"}::text))
      ORDER BY v.label COLLATE app.fr, v.id, s.condition
      LIMIT ${limit + 1}`,
    );
    return { rows };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  const items = answer.rows.slice(0, limit);
  const last = answer.rows.length > limit ? items[items.length - 1] : undefined;
  return send(reply, 200, "branch", "StockPage", {
    items: items.map(lineOf),
    ...(last === undefined ? {} : { next_cursor: lineCursor(last) }),
  });
}

interface MovementRow extends Movement {
  readonly branchId: string;
  readonly variantId: string;
  readonly condition: Condition;
  readonly label: string;
  readonly note: string | null;
  readonly source: Recorder["source"];
  readonly campaignId: string | null;
  readonly grantId: string | null;
  readonly displayName: string | null;
}

/**
 * A movement as the branch's staff read it (the contract's StockMovement): never Studio's operator, nor a
 * reservation's buyer (FQ48): a merge says `studio`, a reserve or release `reservation`, alone. A plan's say
 * `campaign`, and which plan.
 */
function movementOf(row: MovementRow): Record<string, unknown> {
  return {
    id: row.id,
    branch_id: row.branchId,
    variant: { id: row.variantId, label: row.label },
    condition: row.condition,
    reason: row.reason,
    on_hand_delta: row.delta.on_hand,
    free_delta: row.delta.free,
    reserved_delta: row.delta.reserved,
    pooled_delta: row.delta.pooled,
    ...(row.delta.uncovered === 0 ? {} : { uncovered_delta: row.delta.uncovered }),
    counts_after: counts(row.after),
    version_after: row.versionAfter,
    ...(row.note === null ? {} : { note: row.note }),
    recorded_by:
      row.source === "branch"
        ? {
            source: "branch",
            ...(row.grantId === null ? {} : { grant_id: row.grantId }),
            ...(row.displayName === null ? {} : { display_name: row.displayName }),
          }
        : { source: row.source },
    ...(row.campaignId === null ? {} : { campaign_id: row.campaignId }),
    recorded_at: contractInstant(row.recordedUs),
  };
}

interface MovementDbRow {
  id: string;
  seq: string;
  branch_id: string;
  variant_id: string;
  condition: Condition;
  label: string;
  reason: Reason;
  on_hand_delta: number;
  free_delta: number;
  reserved_delta: number;
  pooled_delta: number;
  uncovered_delta: number;
  on_hand_after: number;
  free_after: number;
  reserved_after: number;
  pooled_after: number;
  uncovered_after: number;
  version_after: number;
  note: string | null;
  source: Recorder["source"];
  campaign_id: string | null;
  grant_id: string | null;
  display_name: string | null;
  recorded_us: string;
}

/** The movements `where` names, with their variant's label and the recorder's name now (a person's only). */
async function movementRows(
  tx: postgres.TransactionSql,
  where: postgres.PendingQuery<postgres.Row[]>,
): Promise<(MovementRow & { seq: string })[]> {
  const rows = await tx<MovementDbRow[]>`
    SELECT m.id, m.seq::text AS seq, m.branch_id, m.variant_id, m.condition, v.label, m.reason, m.on_hand_delta, m.free_delta,
           m.reserved_delta, m.pooled_delta, m.uncovered_delta, m.on_hand_after, m.free_after, m.reserved_after,
           m.pooled_after, m.uncovered_after, m.version_after, m.note, m.source, m.campaign_id, m.grant_id,
           CASE WHEN m.source = 'branch' THEN u.display_name END AS display_name,
           (EXTRACT(EPOCH FROM m.recorded_at) * 1000000)::int8::text AS recorded_us
    FROM app.stock_move m
    JOIN app.variant v ON v.id = m.variant_id
    LEFT JOIN app.app_user u ON u.id = m.recorder_id AND m.source = 'branch'
    WHERE ${where}
  `;
  return rows.map((row) => ({
    id: row.id,
    seq: row.seq,
    branchId: row.branch_id,
    variantId: row.variant_id,
    condition: row.condition,
    label: row.label,
    reason: row.reason,
    delta: {
      on_hand: row.on_hand_delta,
      free: row.free_delta,
      reserved: row.reserved_delta,
      pooled: row.pooled_delta,
      uncovered: row.uncovered_delta,
    },
    after: {
      on_hand: row.on_hand_after,
      free: row.free_after,
      reserved: row.reserved_after,
      pooled: row.pooled_after,
      uncovered: row.uncovered_after,
    },
    versionAfter: row.version_after,
    note: row.note,
    source: row.source,
    campaignId: row.campaign_id,
    grantId: row.grant_id,
    displayName: row.display_name,
    recordedUs: fromMicros(row.recorded_us) ?? 0n,
  }));
}

/**
 * A branch's movements (listStockMovements; M11: its history), newest first: by the time each was
 * recorded, then by the order they were written. The cursor is the last movement's id.
 */
export async function listStockMovements(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const query = request.query as { variant_id?: string; condition?: Condition; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const who = await mayRead(deps, tx, request, branchId);
    if ("refusal" in who) return who;
    let after: { recordedUs: string; seq: string } | null = null;
    if (query.cursor !== undefined) {
      if (!ID.test(query.cursor)) return { invalid: "cursor" };
      const [from] = await tx<{ recorded_us: string; seq: string }[]>`
        SELECT (EXTRACT(EPOCH FROM recorded_at) * 1000000)::int8::text AS recorded_us, seq::text AS seq
        FROM app.stock_move WHERE id = ${query.cursor} AND branch_id = ${branchId}
      `;
      if (!from) return { invalid: "cursor" };
      after = { recordedUs: from.recorded_us, seq: from.seq };
    }
    const rows = await movementRows(
      tx,
      tx`m.branch_id = ${branchId}
         AND (${query.variant_id === undefined} OR m.variant_id = ${query.variant_id ?? ""})
         AND (${query.condition === undefined} OR m.condition = ${query.condition ?? "new"})
         AND (${after === null}
              OR ((EXTRACT(EPOCH FROM m.recorded_at) * 1000000)::int8, m.seq)
                 < (${after?.recordedUs ?? "0"}::int8, ${after?.seq ?? "0"}::int8))
         ORDER BY m.recorded_at DESC, m.seq DESC
         LIMIT ${limit + 1}`,
    );
    return { rows };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  const items = answer.rows.slice(0, limit);
  const last = answer.rows.length > limit ? items[items.length - 1] : undefined;
  return send(reply, 200, "branch", "StockMovementPage", {
    items: items.map(movementOf),
    ...(last === undefined ? {} : { next_cursor: last.id }),
  });
}

// ---- Recording.

type MovementBody =
  | {
      reason: "received" | "shelf_sale" | "discrepancy";
      variant_id: string;
      condition?: Condition;
      quantity: number;
      expected_version?: number;
      note?: string;
    }
  | {
      reason: "count";
      variant_id: string;
      condition?: Condition;
      counted_on_hand: number;
      expected_version: number;
      note?: string;
    };

/** The roles whose capabilities hold `adjust_stock` (the owner, a manager: FQ35's default). */
const ADJUSTERS: readonly StaffRole[] = (Object.keys(CAPABILITIES_BY_ROLE) as StaffRole[]).filter((role) =>
  CAPABILITIES_BY_ROLE[role].includes("adjust_stock"),
);

/** The caller's grant the movement is recorded under: the owner's first, else their grant at the branch that gives it. */
async function grantFor(
  tx: postgres.TransactionSql,
  person: Person,
  branch: { id: string; merchantId: string },
  now: ServerNow,
): Promise<string | null> {
  const at = pgInstant(now.epochMicroseconds);
  const [row] = await tx<{ id: string }[]>`
    SELECT id FROM app.staff_grant
    WHERE user_id = ${person.userId} AND merchant_id = ${branch.merchantId} AND starts_at <= ${at}
      AND (ends_at IS NULL OR ends_at > ${at}) AND (revoked_at IS NULL OR revoked_at > ${at})
      AND ((role = 'owner' AND branch_id IS NULL) OR (branch_id = ${branch.id} AND role = ANY(${[...ADJUSTERS]})))
    ORDER BY (role = 'owner') DESC, id
    LIMIT 1
  `;
  return row?.id ?? null;
}

/** The policy on moving the branch's stock, at the clock sampled now (after the locks). */
async function mayAdjust(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  branch: { id: string; merchantId: string } | null,
): Promise<{ readonly person: Person; readonly now: ServerNow } | Refused> {
  if (branch === null) return { refusal: "NOT_FOUND" };
  return allowed(deps, tx, request, { action: "branch.capability", branch, capability: "adjust_stock" });
}

/**
 * Whether the line has units that plans promised, in their pools or held for buyers who paid (T43). Looked at before
 * `lockLine`, which would make an empty line for nothing, and again after it.
 */
async function inAPlan(
  tx: postgres.TransactionSql,
  line: { readonly branchId: string; readonly variantId: string; readonly condition: Condition },
): Promise<boolean> {
  const [held] = await tx`
    SELECT 1 FROM app.branch_stock s
    WHERE s.branch_id = ${line.branchId} AND s.variant_id = ${line.variantId} AND s.condition = ${line.condition}
      AND (s.pooled > 0
           OR EXISTS (SELECT 1 FROM app.reservation r
                      WHERE r.branch_id = s.branch_id AND r.variant_id = s.variant_id AND r.condition = s.condition
                        AND r.state = 'reserved' AND r.source = 'campaign'))`;
  return held !== undefined;
}

/**
 * Records what the shop counted of a line it locked, as `recordStockMovement`'s count does, for the product's own page
 * (./branch-product-page.ts): the refusal it meets, or the units now on hand.
 */
export async function countLine(
  tx: postgres.TransactionSql,
  locked: Line,
  counted: { readonly on_hand: number; readonly expected_version: number },
  by: By & { readonly person: Person; readonly branch: { id: string; merchantId: string }; readonly key: string },
): Promise<{ readonly onHand: number } | Refused> {
  const line = await releaseLapsed(tx, locked, by.now);
  const body = {
    reason: "count",
    variant_id: line.variantId,
    counted_on_hand: counted.on_hand,
    expected_version: counted.expected_version,
  } as const;
  const delta = deltaOf(body, line, await movedOnHandSince(tx, line, counted.expected_version));
  if ("refusal" in delta) return delta;
  const grantId = await grantFor(tx, by.person, by.branch, by.now);
  if (grantId === null) throw new Error("stock: the policy allowed a movement no grant gives");
  const done = await move(tx, line, {
    reason: "count",
    delta,
    recorder: { source: "branch", personId: by.personId, grantId },
    key: by.key,
    requestId: by.requestId,
    now: by.now,
  });
  return { onHand: done.line.on_hand };
}

/**
 * The movement's deltas from the line, or the refusal it meets (after the policy, so nothing is said to
 * others). `versionMoved`: for a count, a movement of units on hand landed since the version it started
 * from (./stock-ledger.ts `movedOnHandSince`: a reservation's reserve or release, or a plan's units, move none); for another,
 * a count landed since the version it was queued against, or that version is newer than the line's.
 *
 * Spec §9's physical exceptions: what reservations and pools hold comes first. A count makes on hand the
 * number counted, free stock what's left beyond the promises, and any promised unit it didn't find
 * uncovered. A discrepancy takes free stock first, then promised units, which stay promised, uncovered;
 * never more than the branch has (STOCK_CONFLICT with the units on hand). A receipt covers uncovered units
 * first. A shelf sale takes free stock only (STOCK_CONFLICT with the free stock, zero while units are
 * uncovered): spec §9's "release only unpromised pool stock before posting an external sale".
 */
function deltaOf(body: MovementBody, line: Line, versionMoved: boolean): Counts | Refused {
  const none = { reserved: 0, pooled: 0 };
  if (versionMoved) {
    return { refusal: "VERSION_CONFLICT", facts: line.version >= 1 ? { current_version: line.version } : {} };
  }
  if (body.reason === "count") {
    const promised = line.reserved + line.pooled;
    const free = Math.max(body.counted_on_hand - promised, 0);
    const uncovered = Math.max(promised - body.counted_on_hand, 0);
    return {
      on_hand: body.counted_on_hand - line.on_hand,
      free: free - line.free,
      uncovered: uncovered - line.uncovered,
      ...none,
    };
  }
  if (body.reason === "received") {
    if (line.on_hand + body.quantity > ON_HAND_MAX) return { refusal: "INVALID_REQUEST", facts: { param: "quantity" } };
    return { on_hand: body.quantity, ...covering(line, body.quantity), ...none };
  }
  if (body.reason === "shelf_sale") {
    if (body.quantity > line.free) return { refusal: "STOCK_CONFLICT", facts: { available: line.free } };
    return { on_hand: -body.quantity, free: -body.quantity, uncovered: 0, ...none };
  }
  if (body.quantity > line.on_hand) return { refusal: "STOCK_CONFLICT", facts: { available: line.on_hand } };
  const fromFree = Math.min(body.quantity, line.free);
  return { on_hand: -body.quantity, free: -fromFree, uncovered: body.quantity - fromFree, ...none };
}

/**
 * Records a movement of a branch's stock (recordStockMovement; M11), as one command (T54). A count
 * must start from the line's version now; a receipt, a shelf sale or a discrepancy queued against an
 * older version applies unless a count landed since (the contract's rule), or the version is newer
 * than the line's. Free stock never goes below zero (T22, T23): a count or a discrepancy past it leaves
 * promised units uncovered, and the line's exception opens (./stock-ledger.ts `move`; spec §9).
 */
export async function recordStockMovement(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { branch_id: branchId } = request.params as { branch_id: string };
  const body = request.body as MovementBody;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    // The policy first, so a caller who can't see the branch learns nothing from the header (T7).
    const who = await deps.sql.begin(async (tx) => mayAdjust(deps, tx, request, await branchFacts(tx, branchId)));
    if ("refusal" in who) return problem(reply, who.refusal, who.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId: "recordStockMovement",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: postgres.TransactionSql): Promise<Refusing> => {
      const who = await mayAdjust(deps, tx, request, await branchFacts(tx, branchId));
      return "refusal" in who ? who : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const branch = await branchFacts(tx, branchId);
    // The policy before any lock, so a caller it refuses holds nothing and makes no line at another's
    // branch; it decides again below, at the clock after the locks (T54).
    const first = await mayAdjust(deps, tx, request, branch);
    if ("refusal" in first || branch === null) return "refusal" in first ? first : { refusal: "NOT_FOUND" };
    // The locks (./stock-ledger.ts): the variant shared, the branch's registration of it for what a count or a
    // delivery says of the product (ADR-090), then the line in the condition named (new
    // when none is, ADR-052), made empty if it isn't there. The condition, named or read as new as
    // Stage 1's movements were, must be one the variant's latest published catalog version allows (new
    // alone for a variant never published), as a registration's must. A branch may hold a
    // variant new and used, each its own line (ADR-052). A merged or archived variant has no line to
    // move: STATE_CONFLICT. But an archived one of which people paid for units, in a plan: what's missing of them is
    // still said, by a count or a loss (spec §9; FQ78).
    const variant = (await lockVariants(tx, [body.variant_id], "share")).get(body.variant_id);
    const condition = body.condition ?? "new";
    const allowedHere = stockConditionAllowed(
      (await namedEntries(tx, [body.variant_id])).get(body.variant_id),
      condition,
    );
    const wanted = { branchId, variantId: body.variant_id, condition };
    const said = body.reason === "count" || body.reason === "discrepancy";
    const open =
      variant?.status === "active" || (variant?.status === "archived" && said && (await inAPlan(tx, wanted)));
    // What a count finds, or a delivery brings, also says whether the product the branch registered is in stock (ADR-090):
    // of one still sold. An archived one's registration only waits to be removed (0018).
    const tells = body.reason === "count" || body.reason === "received";
    const registered = variant?.status === "active" && allowedHere && tells ? await lockRegistration(tx, wanted) : null;
    const locked = open && allowedHere ? await lockLine(tx, wanted) : null;
    const who = await mayAdjust(deps, tx, request, branch);
    if ("refusal" in who) return who;
    if (variant === undefined) return { refusal: "NOT_FOUND", facts: { param: "variant_id" } };
    if (variant.status === "active" && !allowedHere)
      return { refusal: "INVALID_REQUEST", facts: { param: "condition" } };
    // A plan whose last unit went while this waited for the line leaves an archived product's as it is.
    if (locked === null || (variant.status !== "active" && !(await inAPlan(tx, wanted))))
      return { refusal: "STATE_CONFLICT" };
    // What the line's lapsed reservations hold goes back to free stock first, once (A05).
    const line = await releaseLapsed(tx, locked, who.now);
    const expected = body.expected_version;
    const versionMoved =
      body.reason === "count"
        ? await movedOnHandSince(tx, line, body.expected_version)
        : expected !== undefined && (expected > line.version || (await countedSince(tx, line, expected)));
    const delta = deltaOf(body, line, versionMoved);
    if ("refusal" in delta) return delta;
    const grantId = await grantFor(tx, who.person, branch, who.now);
    if (grantId === null) throw new Error("stock: the policy allowed a movement no grant gives");
    const done = await move(tx, line, {
      reason: body.reason,
      delta,
      note: body.note,
      recorder: { source: "branch", personId: who.person.userId, grantId },
      key,
      requestId: request.id,
      now: who.now,
    });
    await stockSays(tx, registered, done.line.on_hand, {
      personId: who.person.userId,
      requestId: request.id,
      now: who.now,
    });
    const [name] = await tx<{ display_name: string | null }[]>`
      SELECT display_name FROM app.app_user WHERE id = ${who.person.userId}
    `;
    return {
      ok: {
        status: 201,
        audience: "branch",
        schema: "StockMovement",
        value: movementOf({
          ...done.movement,
          branchId,
          variantId: variant.id,
          condition: line.condition,
          label: variant.label,
          note: body.note ?? null,
          source: "branch",
          campaignId: null,
          grantId,
          displayName: name?.display_name ?? null,
        }),
        now: who.now,
      },
    };
  });
}
