// The packs Le Prix du Jour follows (the contract's followDailyPack, previewDailyPackStop and stopDailyPack;
// cat §9.1, §9.3; ux §27; S02; ADR-071; T1, T6, T7, T8, T24, T54, T55, T64, T72;
// docs/plans/stage-3-followed-packs.md).
//
// An exact variant is followed from the first price a shop gives it (ADR-090: ./branch-product-page.ts), or before it by
// Studio's administrators, who alone stop one, and alone follow it again. `app.daily_pack` holds
// those followed now and `app.daily_pack_change` every start and end, for good (db/migrations/0049, 0106): a stop
// here, or the variant's archive (./catalog-publish.ts) or merge (./studio-merge.ts), which end it with
// `endDailyPack`. Following or stopping writes to nothing else: registrations, requests, offers and
// reservations stay as they are (T72), and what each part of Le Prix du Jour shows is decided at its read.
//
// Locks, in ADR-071's order: the variant (`FOR SHARE` to follow, so no archive or merge ends it meanwhile;
// `FOR UPDATE` to stop, as an archive takes it, so no registration moves while they're compared), the pack's
// row `FOR UPDATE`, then the entry, whose version moves; the clock after them (T1). A pack not followed has
// no row to lock: two follows at once wait for each other at the entry; a shop's first price takes the variant
// `FOR UPDATE`, so it waits for either, and leaves the entry's version alone, since nothing an operator edits changed.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { comparedPacks, countedPrices, packCompared } from "./authz/prices.ts";
import {
  callerOf,
  entriesById,
  entryGaps,
  lockEntry,
  operator,
  packRows,
  refusalBefore,
  type EntryRow,
  type PackRow,
} from "./catalog-entries.ts";
import { audit, idempotencyKey, ifMatch, outbox, requestHash, runCommand, type Outcome } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { lockVariants } from "./stock-ledger.ts";
import { PREVIEW_MINUTES } from "./studio-geography.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, later, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** A pack followed now: the change that started it. */
export interface DailyPack {
  readonly changeId: string;
}

const PACK_LOCKS = {
  none: (tx: Tx) => tx``,
  share: (tx: Tx) => tx`FOR SHARE`,
  update: (tx: Tx) => tx`FOR UPDATE`,
} as const;

/** The pack's row, or null when it isn't followed; locked whole for a command that may end it, shared for a price (ADR-071). */
export async function dailyPack(
  tx: Tx,
  variantId: string,
  lock: keyof typeof PACK_LOCKS = "none",
): Promise<DailyPack | null> {
  const [row] = await tx<{ change_id: string }[]>`
    SELECT change_id FROM app.daily_pack WHERE variant_id = ${variantId} ${PACK_LOCKS[lock](tx)}
  `;
  return row === undefined ? null : { changeId: row.change_id };
}

/**
 * What rests on a pack at `now` (the contract's DailyPackUse; T8: counts only): its active registrations
 * sold new, the shops whose price list holds it; their prices that count (./authz/prices.ts); and the open
 * questions buyers asked about it, and the alerts watching it.
 */
export interface DailyPackUse {
  readonly registrations: number;
  readonly prices: number;
  readonly price_inquiries: number;
  readonly price_alerts: number;
}

/** The shops whose price list holds the pack: its active registrations sold new. */
async function packRegistrations(tx: Tx, variantId: string): Promise<number> {
  const [row] = await tx<{ registrations: number }[]>`
    SELECT count(*)::int AS registrations FROM app.branch_product
    WHERE variant_id = ${variantId} AND state = 'active' AND condition = 'new'
  `;
  return row?.registrations ?? 0;
}

/** The pack and those merged into it, as the ids of a recursive query, `became` (T64). */
const became = (tx: Tx, variantId: string) => tx`
  became (id) AS (
    SELECT ${variantId}::text
    UNION
    SELECT v.id::text FROM became b JOIN app.variant v ON v.merged_into = b.id
  )
`;

/** The buyers' alerts watching the pack now, active as each buyer reads theirs (B25; T8: a count, naming none). */
async function activeAlerts(tx: Tx, variantId: string, now: ServerNow): Promise<number> {
  const [row] = await tx<{ n: number }[]>`
    WITH RECURSIVE ${became(tx, variantId)}
    SELECT count(*)::int4 AS n FROM app.price_alert a JOIN became b ON b.id = a.variant_id
    WHERE NOT a.paused AND a.expires_at > ${pgInstant(now.epochMicroseconds)} AND ${packCompared(tx, tx`${variantId}`)}
  `;
  return row?.n ?? 0;
}

/** The questions still open about the pack's price, those asked about one merged into it included (B12). */
async function openInquiries(tx: Tx, variantId: string, now: ServerNow): Promise<number> {
  const at = pgInstant(now.epochMicroseconds);
  const [row] = await tx<{ n: number }[]>`
    WITH RECURSIVE ${became(tx, variantId)}
    SELECT count(*)::int4 AS n FROM app.price_inquiry i JOIN became b ON b.id = i.variant_id
    WHERE i.asked_at <= ${at} AND i.expires_at > ${at}
  `;
  return row?.n ?? 0;
}

export async function dailyPackUse(tx: Tx, variantId: string, now: ServerNow): Promise<DailyPackUse> {
  return {
    registrations: await packRegistrations(tx, variantId),
    prices: await countedPrices(tx, variantId, now),
    price_inquiries: await openInquiries(tx, variantId, now),
    price_alerts: await activeAlerts(tx, variantId, now),
  };
}

/** A start or an end, as it's written. */
interface Change {
  readonly variantId: string;
  readonly change: "followed" | "stopped" | "archived" | "merged";
  readonly previewId: string | null;
  readonly reason: string;
  readonly operatorId: string;
  readonly requestId: string;
  readonly now: ServerNow;
}

/** A start made by a branch's first price (ADR-090): the branch, in place of Studio's operator and their reason. */
interface Opening {
  readonly variantId: string;
  readonly change: "followed";
  readonly branchId: string;
  readonly requestId: string;
  readonly now: ServerNow;
}

/** Writes a change, numbered after the pack's last, with its outbox event (T55: ids and a number); its id. */
async function recordChange(tx: Tx, change: Change | Opening): Promise<string> {
  const id = newId("dpc");
  const by =
    "branchId" in change
      ? { branchId: change.branchId, operatorId: null, reason: null, previewId: null }
      : { branchId: null, operatorId: change.operatorId, reason: change.reason, previewId: change.previewId };
  const [row] = await tx<{ number: number }[]>`
    INSERT INTO app.daily_pack_change (id, variant_id, number, change, preview_id, reason, operator_id, branch_id,
                                       changed_at)
    SELECT ${id}, ${change.variantId}, COALESCE(max(number), 0) + 1, ${change.change}, ${by.previewId},
           ${by.reason}, ${by.operatorId}, ${by.branchId}, ${pgInstant(change.now.epochMicroseconds)}
    FROM app.daily_pack_change WHERE variant_id = ${change.variantId}
    RETURNING number
  `;
  if (row === undefined) throw new Error("daily-packs: a change wasn't written");
  await outbox(tx, {
    type: change.change === "followed" ? "daily_pack.followed" : "daily_pack.ended",
    aggregateType: "daily_pack",
    aggregateId: change.variantId,
    aggregateVersion: row.number,
    requestId: change.requestId,
    now: change.now,
    payload: { variant_id: change.variantId, change_id: id },
  });
  return id;
}

/**
 * Ends a pack's following, under its row's lock (`dailyPack` with "update"): its row goes and its end is
 * written, by a stop, or with the variant's archive or merge, whose operator and reason it takes.
 */
export async function endDailyPack(
  tx: Tx,
  end: Omit<Change, "change" | "previewId"> &
    ({ readonly change: "stopped"; readonly previewId: string } | { readonly change: "archived" | "merged" }),
): Promise<string> {
  const id = await recordChange(tx, { ...end, previewId: end.change === "stopped" ? end.previewId : null });
  const gone = await tx`DELETE FROM app.daily_pack WHERE variant_id = ${end.variantId} RETURNING 1`;
  if (gone.length !== 1) throw new Error("daily-packs: ended a pack that wasn't followed");
  return id;
}

/** Writes the start of a pack's following: the change, and the pack's row. Its variant is locked by the caller. */
async function startDailyPack(tx: Tx, start: (Change & { readonly change: "followed" }) | Opening): Promise<string> {
  const id = await recordChange(tx, start);
  await tx`
    INSERT INTO app.daily_pack (variant_id, change_id, followed_since)
    VALUES (${start.variantId}, ${id}, ${pgInstant(start.now.epochMicroseconds)})
  `;
  return id;
}

/**
 * What a shop's price of a variant sold new meets in Le Prix du Jour (ADR-090), by variant: `compared`, followed
 * already; `opens`, nobody followed it yet and it's exact enough, so this price starts it; `stopped` by Studio, which
 * alone follows it again; `not_exact`, for what it lacks (./daily-pack-rules.ts); or `unpublished`, archived or
 * merged included. The caller that acts on `opens` holds the variant whole, so that two first prices don't both.
 */
export type PriceOpening = "compared" | "opens" | "stopped" | "not_exact" | "unpublished";

export async function priceOpenings(tx: Tx, variantIds: readonly string[]): Promise<Map<string, PriceOpening>> {
  const rows = await packRows(tx, variantIds);
  const compared = await comparedPacks(tx, variantIds);
  const openingOf = (row: PackRow): PriceOpening => {
    if (row.kind !== "variant" || row.published === null || row.archived_us !== null) return "unpublished";
    if (compared.has(row.id)) return "compared";
    // One followed whose catalog version is no longer sold new has nothing to compare (FQ108).
    if (row.followed_us !== null || entryGaps(row).length > 0) return "not_exact";
    return row.stopped_us === null ? "opens" : "stopped";
  };
  return new Map(rows.map((row) => [row.id, openingOf(row)]));
}

/** Follows a pack from a branch's first price of it: the caller found that it `opens`, under the variant's lock. */
export async function openDailyPack(tx: Tx, opening: Omit<Opening, "change">): Promise<void> {
  await startDailyPack(tx, { ...opening, change: "followed" });
}

/** The entry's version moved with an operator's change, as with any change to its record. */
async function moveEntry(tx: Tx, entryId: string, now: ServerNow): Promise<void> {
  await tx`
    UPDATE app.catalog_entry SET version = version + 1, updated_at = ${pgInstant(now.epochMicroseconds)}
    WHERE id = ${entryId}
  `;
}

/** The contract's DailyPackChange. */
async function changeAnswer(
  tx: Tx,
  row: EntryRow,
  change: { id: string; followed: boolean; reason: string; operatorId: string; now: ServerNow },
): Promise<Outcome> {
  if (row.published === null) throw new Error("daily-packs: a pack that was never published");
  const [name] = await tx<{ display_name: string | null }[]>`
    SELECT display_name FROM app.app_user WHERE id = ${change.operatorId}
  `;
  return {
    ok: {
      status: 201,
      audience: "studio",
      schema: "DailyPackChange",
      value: {
        id: change.id,
        entry: { id: row.id, kind: row.kind, title: row.published.title },
        followed: change.followed,
        reason: change.reason,
        by: operator(change.operatorId, name?.display_name ?? null),
        changed_at: contractInstant(change.now.epochMicroseconds),
      },
      now: change.now,
    },
  };
}

/**
 * Follows a pack (followDailyPack; S02; cat §9.3): `If-Match` on the entry as read; a family, a variant that
 * lacks something (./daily-pack-rules.ts), or one already followed, STATE_CONFLICT. It writes the change
 * with the operator's reason, the pack's row, the entry's version, the audit and the outbox event.
 */
export async function followDailyPack(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { entry_id: entryId } = request.params as { entry_id: string };
  const body = request.body as { reason: string };
  const expected = ifMatch(request.headers["if-match"]);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin((tx) => refusalBefore(deps, request, "followDailyPack", entryId, tx));
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerOf(request),
    operationId: "followDailyPack",
    key,
    hash: requestHash(request.method, request.url, body),
    // The key reused on an entry that doesn't exist answers as that entry does (T7).
    mayReplay: (tx: Tx) => refusalBefore(deps, request, "followDailyPack", entryId, tx),
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // The policy before any lock, so a role it refuses holds nothing; again after the locks (T54).
    const first = studioActor(request, "followDailyPack", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    await lockVariants(tx, [entryId], "share");
    const locked = await lockEntry(tx, entryId);
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "followDailyPack", now);
    if ("refusal" in actor) return actor;
    if (locked === null) return { refusal: "NOT_FOUND" };
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (locked.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
    const row = (await entriesById(tx, [entryId])).get(entryId);
    if (row === undefined) throw new Error("daily-packs: the entry went missing under its lock");
    if (row.kind !== "variant" || row.followed_us !== null || entryGaps(row).length > 0) {
      return { refusal: "STATE_CONFLICT" };
    }
    const id = await startDailyPack(tx, {
      variantId: entryId,
      change: "followed",
      previewId: null,
      reason: body.reason,
      operatorId: actor.userId,
      requestId: request.id,
      now,
    });
    await moveEntry(tx, entryId, now);
    await audit(tx, {
      actorId: actor.userId,
      action: "daily_pack.follow",
      targetType: "catalog_entry",
      targetId: entryId,
      reason: body.reason,
      requestId: request.id,
      now,
    });
    return changeAnswer(tx, row, { id, followed: true, reason: body.reason, operatorId: actor.userId, now });
  });
}

/**
 * Previews stopping a pack (previewDailyPackStop; S02; ux §27): what rests on it now, kept for the operator
 * for PREVIEW_MINUTES with the change it's followed under. No entry, NOT_FOUND naming `variant_id`; one that
 * isn't followed, STATE_CONFLICT.
 */
export async function previewDailyPackStop(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { variant_id: string };
  return runCommand(deps, reply, undefined, async (tx): Promise<Outcome> => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "previewDailyPackStop", now);
    if ("refusal" in actor) return actor;
    const row = (await entriesById(tx, [body.variant_id])).get(body.variant_id);
    if (row === undefined) return { refusal: "NOT_FOUND", facts: { param: "variant_id" } };
    const pack = await dailyPack(tx, row.id);
    if (pack === null || row.published === null) return { refusal: "STATE_CONFLICT" };
    const affected = await dailyPackUse(tx, row.id, now);
    const id = newId("dpp");
    const expires = later(now, PREVIEW_MINUTES * 60_000);
    await tx`
      INSERT INTO app.daily_pack_stop_preview (id, operator_id, variant_id, change_id, registrations, created_at,
                                               expires_at)
      VALUES (${id}, ${actor.userId}, ${row.id}, ${pack.changeId}, ${affected.registrations},
              ${pgInstant(now.epochMicroseconds)}, ${pgInstant(expires)})
    `;
    return {
      ok: {
        status: 200,
        audience: "studio",
        schema: "DailyPackStopPreview",
        value: {
          preview_id: id,
          entry: { id: row.id, kind: row.kind, title: row.published.title },
          affected,
          expires_at: contractInstant(expires),
          server_time: contractInstant(now.epochMicroseconds),
        },
        now,
      },
    };
  });
}

interface StopPreviewRow {
  readonly operator_id: string;
  readonly variant_id: string;
  readonly change_id: string;
  readonly registrations: number;
  readonly expires_us: string;
}

/**
 * Stops a pack from the operator's own preview (stopDailyPack; S02; T72): a preview that's missing or
 * another operator's is NOT_FOUND naming `preview_id`; expired, or a pack stopped or started again since,
 * or whose registrations' number changed, PREVIEW_STALE. The pack's row goes, with its change, the entry's
 * version, the audit with the reason and the outbox event; nothing else is written to.
 */
export async function stopDailyPack(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const body = request.body as { preview_id: string; reason: string };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerOf(request),
    operationId: "stopDailyPack",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: Tx) => {
      const actor = studioActor(request, "stopDailyPack", await deps.clock.sample(tx));
      return "refusal" in actor ? actor : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // The policy before any lock, so a role it refuses holds nothing; again after the locks (T54).
    const first = studioActor(request, "stopDailyPack", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    // A preview never changes (db/migrations/0049), so it's read before the locks, to know what to lock.
    const [preview] = await tx<StopPreviewRow[]>`
      SELECT operator_id, variant_id, change_id, registrations,
             (EXTRACT(EPOCH FROM expires_at) * 1000000)::int8::text AS expires_us
      FROM app.daily_pack_stop_preview WHERE id = ${body.preview_id}
    `;
    let pack: DailyPack | null = null;
    if (preview !== undefined) {
      await lockVariants(tx, [preview.variant_id], "update");
      pack = await dailyPack(tx, preview.variant_id, "update");
      await lockEntry(tx, preview.variant_id);
    }
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "stopDailyPack", now);
    if ("refusal" in actor) return actor;
    if (preview === undefined || preview.operator_id !== actor.userId) {
      return { refusal: "NOT_FOUND", facts: { param: "preview_id" } };
    }
    const expired = now.epochMicroseconds >= (fromMicros(preview.expires_us) ?? 0n);
    if (expired || pack?.changeId !== preview.change_id) return { refusal: "PREVIEW_STALE" };
    if ((await packRegistrations(tx, preview.variant_id)) !== preview.registrations) {
      return { refusal: "PREVIEW_STALE" };
    }
    const row = (await entriesById(tx, [preview.variant_id])).get(preview.variant_id);
    if (row === undefined) throw new Error("daily-packs: a preview's entry is gone");
    const id = await endDailyPack(tx, {
      variantId: row.id,
      change: "stopped",
      previewId: body.preview_id,
      reason: body.reason,
      operatorId: actor.userId,
      requestId: request.id,
      now,
    });
    await moveEntry(tx, row.id, now);
    await audit(tx, {
      actorId: actor.userId,
      action: "daily_pack.stop",
      targetType: "catalog_entry",
      targetId: row.id,
      reason: body.reason,
      requestId: request.id,
      now,
    });
    return changeAnswer(tx, row, { id, followed: false, reason: body.reason, operatorId: actor.userId, now });
  });
}
