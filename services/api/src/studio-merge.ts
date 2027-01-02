// Studio's variant merges (the contract's previewVariantMerge and mergeVariants; spec §19, §26; ux
// §27; S02; T1, T22, T24, T54, T55, T59; docs/plans/stage-1-stock.md).
//
// A preview counts what merging a duplicate into another variant would touch: the branches that hold
// its units, its stock lines and their units, its branches' registrations and those the merge would
// remove, the open requests and offers that name it, for the operator who made it, for PREVIEW_MINUTES. The merge is a command (./command.ts): its receipt; both variants locked,
// then the duplicate's row in Le Prix du Jour (ADR-071), then the duplicate's registrations and the target's at those branches (ADR-053), then the
// duplicate's lines and the target's at those branches, in the ledger's order (./stock-ledger.ts);
// the clock; the policy; the preview checked again, the duplicate's lines' reservations past their
// deadline released (./reservation-holds.ts: free units, as the preview read them); then, at each branch
// and in each condition
// (ADR-052), a `merge_out` emptying the duplicate's line and a `merge_in` adding its units to the
// target's; each registration of the duplicate moved to the target, or removed where the branch has
// the target registered in that condition already or the target's catalog entry doesn't take it (not
// a published variant, archived, or its latest version not allowing the condition); the duplicate marked merged
// into the target and its following in Le Prix du Jour ended (./daily-packs.ts), the
// merge's row, its audit event and its outbox events, together. Nothing that names the duplicate is
// rewritten: its movements and proposals keep it (spec §26: a merge can't change an agreement).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { photosMoved } from "./branch-photo-jobs.ts";
import { lockEntryAndFamily } from "./catalog-entries.ts";
import {
  namedEntries,
  registrable,
  registrationChanged,
  stockConditionAllowed,
  type RegistrationFacts,
} from "./branch-products.ts";
import { audit, idempotencyKey, outbox, requestHash, runCommand, type Outcome } from "./command.ts";
import { dailyPack, dailyPackUse, endDailyPack } from "./daily-packs.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { dispatchNewlyAdmitted } from "./leads.ts";
import { openOffersNaming, openPlansNaming, openRequestsNaming } from "./open-requests.ts";
import {
  covering,
  lineOrder,
  lockLine,
  lockVariants,
  move,
  ON_HAND_MAX,
  type Condition,
  type Line,
  type LineKey,
  type VariantLock,
} from "./stock-ledger.ts";
import { lapsedUnits, releaseLapsed } from "./reservation-holds.ts";
import { PREVIEW_MINUTES } from "./studio-geography.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, later, pgInstant } from "./time/instants.ts";

interface SourceLine {
  branch_id: string;
  condition: Condition;
  version: number;
  on_hand: number;
  reserved: number;
  pooled: number;
}

/**
 * The duplicate's lines (those a movement made), by branch in code-point order, then condition
 * (./stock-ledger.ts), their reserved units without those of reservations past their deadline at `now`
 * (T1: free, as their release will make them).
 */
async function sourceLines(tx: postgres.TransactionSql, variantId: string, now: ServerNow): Promise<SourceLine[]> {
  const lapsed = lapsedUnits(
    tx,
    { branch: tx`s.branch_id`, variant: tx`s.variant_id`, condition: tx`s.condition` },
    pgInstant(now.epochMicroseconds),
  );
  return tx<SourceLine[]>`
    SELECT s.branch_id, s.condition, s.version, s.on_hand, s.reserved - ${lapsed} AS reserved, s.pooled
    FROM app.branch_stock s
    WHERE s.variant_id = ${variantId} AND s.version >= 1
    ORDER BY s.branch_id COLLATE "C", s.condition COLLATE "C"
  `;
}

/**
 * Whether the merge can't take the duplicate's units into the target's lines: at a branch, in a
 * condition, they would take the target's line in that condition past the ledger's cap. The target's
 * line in the other condition is another line (ADR-052), which the merge leaves alone.
 */
async function noRoom(tx: postgres.TransactionSql, targetId: string, lines: readonly SourceLine[]): Promise<boolean> {
  const held = await tx<{ branch_id: string; condition: Condition; on_hand: number }[]>`
    SELECT branch_id, condition, on_hand FROM app.branch_stock
    WHERE variant_id = ${targetId} AND branch_id = ANY(${lines.map((line) => line.branch_id)})
  `;
  return lines.some((line) =>
    held.some(
      (row) =>
        row.branch_id === line.branch_id &&
        row.condition === line.condition &&
        row.on_hand + line.on_hand > ON_HAND_MAX,
    ),
  );
}

/** The lines as a preview keeps them, to tell whether any was made, moved or gone since. */
const linesKey = (lines: readonly SourceLine[]): [string, Condition, number][] =>
  lines.map((line) => [line.branch_id, line.condition, line.version]);

/** The duplicate's registrations not removed, in id order, as a preview keeps them: [id, version]. */
async function sourceRegistrations(tx: postgres.TransactionSql, variantId: string): Promise<[string, number][]> {
  const rows = await tx<{ id: string; version: number }[]>`
    SELECT id, version FROM app.branch_product
    WHERE variant_id = ${variantId} AND state <> 'removed'
    ORDER BY id COLLATE "C"
  `;
  return rows.map((row) => [row.id, row.version]);
}

/**
 * The duplicate's registrations not removed, and the target's at the same branch in the same condition, in id
 * order; for the merge itself, locked (ADR-053: after the variants, before the lines).
 */
async function bothRegistrations(
  tx: postgres.TransactionSql,
  sourceId: string,
  targetId: string,
  lock: boolean,
): Promise<RegistrationFacts[]> {
  return tx<RegistrationFacts[]>`
    SELECT p.id, p.branch_id, p.variant_id, p.condition, p.state, p.availability, p.version
    FROM app.branch_product p
    WHERE p.state <> 'removed'
      AND (p.variant_id = ${sourceId}
           OR (p.variant_id = ${targetId}
               AND EXISTS (SELECT 1 FROM app.branch_product s
                           WHERE s.variant_id = ${sourceId} AND s.state <> 'removed'
                             AND s.branch_id = p.branch_id AND s.condition = p.condition)))
    ORDER BY p.id COLLATE "C"
    ${lock ? tx`FOR NO KEY UPDATE OF p` : tx``}
  `;
}

/**
 * Why the merge removes a registration of the duplicate instead of moving it, or undefined when it moves: `ended`,
 * the target's catalog entry wouldn't take it (registerBranchProducts' rules); `doubled`, its branch has the target
 * registered in that condition already, among `both`, which keeps its own state (ADR-053: a merge never grants a
 * branch demand it didn't have).
 */
function removedByMerge(
  row: RegistrationFacts,
  both: readonly RegistrationFacts[],
  targetId: string,
  target: Parameters<typeof registrable>[0],
): "ended" | "doubled" | undefined {
  if (!registrable(target, row.condition)) return "ended";
  const already = both.some(
    (other) => other.variant_id === targetId && other.branch_id === row.branch_id && other.condition === row.condition,
  );
  return already ? "doubled" : undefined;
}

const ref = (variant: VariantLock) => ({ id: variant.id, label: variant.label });

/**
 * Previews merging a duplicate into another variant (previewVariantMerge; S02, ux §27). Both are
 * active and different: the same one twice is INVALID_REQUEST naming `target_variant_id`; one missing,
 * merged or archived NOT_FOUND naming it (as a match to one answers, and Studio's merge page reads).
 * Units reserved or pooled on the duplicate are UNITS_COMMITTED: those promises point at it (T22).
 * A target's line that would pass the ledger's cap with the duplicate's units, or units in a condition
 * the target's catalog doesn't allow (./branch-products.ts `stockConditionAllowed`), where no movement
 * could reach them again, is INVALID_REQUEST naming `source_variant_id`.
 */
export async function previewVariantMerge(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { source_variant_id: string; target_variant_id: string };
  return runCommand(deps, reply, undefined, async (tx): Promise<Outcome> => {
    // The policy before any lock, so a role it refuses holds nothing; again after the locks (T54).
    const first = studioActor(request, "previewVariantMerge", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    // Shared: no merge commits while the counts are read; a branch's movements go on.
    const variants = await lockVariants(tx, [body.source_variant_id, body.target_variant_id], "share");
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "previewVariantMerge", now);
    if ("refusal" in operator) return operator;
    if (body.source_variant_id === body.target_variant_id) {
      return { refusal: "INVALID_REQUEST", facts: { param: "target_variant_id" } };
    }
    const source = variants.get(body.source_variant_id);
    if (source?.status !== "active") return { refusal: "NOT_FOUND", facts: { param: "source_variant_id" } };
    const target = variants.get(body.target_variant_id);
    if (target?.status !== "active") return { refusal: "NOT_FOUND", facts: { param: "target_variant_id" } };
    const lines = await sourceLines(tx, source.id, now);
    if (lines.some((line) => line.reserved + line.pooled > 0)) return { refusal: "UNITS_COMMITTED" };
    // A target's line in the same condition must take the duplicate's units within the ledger's cap, in
    // a condition the target's catalog allows, read under the target's shared lock (a publication takes
    // the variant first).
    const takes = (await namedEntries(tx, [target.id])).get(target.id);
    const stranded = lines.some((line) => line.on_hand > 0 && !stockConditionAllowed(takes, line.condition));
    if (stranded || (await noRoom(tx, target.id, lines)))
      return { refusal: "INVALID_REQUEST", facts: { param: "source_variant_id" } };
    const branches = new Set(lines.filter((line) => line.on_hand > 0).map((line) => line.branch_id)).size;
    const units = lines.reduce((sum, line) => sum + line.on_hand, 0);
    const registrations = await sourceRegistrations(tx, source.id);
    // What the merge ends, and what goes on as the target's: shown, not kept with the preview, since none of it
    // makes the merge another one.
    const both = await bothRegistrations(tx, source.id, target.id, false);
    const removed = both
      .filter((row) => row.variant_id === source.id)
      .map((row) => removedByMerge(row, both, target.id, takes));
    const [open] = await tx<{ open_requests: number; open_offers: number; open_buying_plans: number }[]>`
      SELECT (${openRequestsNaming(tx, source.id, now)}) AS open_requests,
             (${openOffersNaming(tx, source.id, now)}) AS open_offers,
             (${openPlansNaming(tx, source.id, now)}) AS open_buying_plans`;
    if (open === undefined) throw new Error("studio-merge: a preview's counts went missing");
    const followed = await dailyPack(tx, source.id);
    const id = newId("vmp");
    const expires = later(now, PREVIEW_MINUTES * 60_000);
    await tx`
      INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id, source_version,
                                             target_version, branches, stock_lines, units, lines, registrations,
                                             registration_key, source_daily_pack, created_at, expires_at)
      VALUES (${id}, ${operator.userId}, ${source.id}, ${target.id}, ${source.version}, ${target.version},
              ${branches}, ${lines.length}, ${units}, ${tx.json(linesKey(lines))}, ${registrations.length},
              ${tx.json(registrations)}, ${followed?.changeId ?? null}, ${pgInstant(now.epochMicroseconds)},
              ${pgInstant(expires)})
    `;
    return {
      ok: {
        status: 200,
        audience: "studio",
        schema: "VariantMergePreview",
        value: {
          preview_id: id,
          source: ref(source),
          target: ref(target),
          affected: {
            branches,
            stock_lines: lines.length,
            units,
            registrations: registrations.length,
            registrations_doubled: removed.filter((why) => why === "doubled").length,
            registrations_ended: removed.filter((why) => why === "ended").length,
            ...open,
            ...(followed === null ? {} : { daily_pack: await dailyPackUse(tx, source.id, now) }),
          },
          expires_at: contractInstant(expires),
          server_time: contractInstant(now.epochMicroseconds),
        },
        now,
      },
    };
  });
}

interface PreviewRow {
  operator_id: string;
  source_variant_id: string;
  target_variant_id: string;
  source_version: number;
  target_version: number;
  lines: unknown[];
  registration_key: [string, number][];
  source_daily_pack: string | null;
  expires_us: string;
}

/**
 * Merges a duplicate into another variant (mergeVariants; S02), from the operator's own preview: one
 * that's missing or another operator's is NOT_FOUND naming `preview_id`; expired, or a variant that
 * changed since, PREVIEW_STALE; units reserved or pooled on the duplicate now, UNITS_COMMITTED; a line
 * of the duplicate made, moved or gone since, a target's line grown past what the cap leaves for the
 * duplicate's units, a registration of the duplicate made, changed or removed since, or the duplicate
 * followed or stopped in Le Prix du Jour since, PREVIEW_STALE.
 */
export async function mergeVariants(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const body = request.body as { preview_id: string; reason: string };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  // The route's onRequest (./app.ts) lets only a live Studio session through, so the caller is a
  // Studio account; the role is the policy's to judge, after the locks and the clock.
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "studio" ? actor.userId : "",
    operationId: "mergeVariants",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: postgres.TransactionSql) => {
      const now = await deps.clock.sample(tx);
      const operator = studioActor(request, "mergeVariants", now);
      return "refusal" in operator ? operator : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // The policy before any lock, so a role it refuses holds nothing; again after the locks (T54).
    const first = studioActor(request, "mergeVariants", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    // A preview never changes (db/migrations/0011), so it's read before the locks, to know what to lock.
    const [preview] = await tx<PreviewRow[]>`
      SELECT operator_id, source_variant_id, target_variant_id, source_version, target_version, lines,
             registration_key, source_daily_pack, (EXTRACT(EPOCH FROM expires_at) * 1000000)::int8::text AS expires_us
      FROM app.variant_merge_preview WHERE id = ${body.preview_id}
    `;
    // The locks: both variants whole; then the duplicate's row in Le Prix du Jour; then, once no
    // registration or movement can be made of the duplicate, its registrations and the target's at those branches (ADR-053); then its lines and
    // the target's at those branches, by branch, variant and condition.
    const variants =
      preview === undefined
        ? new Map<string, VariantLock>()
        : await lockVariants(tx, [preview.source_variant_id, preview.target_variant_id], "update");
    const source = preview === undefined ? undefined : variants.get(preview.source_variant_id);
    const target = preview === undefined ? undefined : variants.get(preview.target_variant_id);
    const usable = source?.status === "active" && target?.status === "active";
    // The duplicate's row in Le Prix du Jour, if it's followed there, which the merge ends (ADR-071).
    const followed = usable ? await dailyPack(tx, source.id, "update") : null;
    const registrations = usable ? await bothRegistrations(tx, source.id, target.id, true) : [];
    // Which lines to lock, by branch and condition alone: their counts are read again under the locks, at
    // the clock read after them (T1), so the clock sampled here decides nothing.
    const found = usable ? await sourceLines(tx, source.id, await deps.clock.sample(tx)) : [];
    const locks: { out: Line; into: Line }[] = [];
    if (usable) {
      const keys: LineKey[] = found.flatMap((line) => [
        { branchId: line.branch_id, variantId: source.id, condition: line.condition },
        { branchId: line.branch_id, variantId: target.id, condition: line.condition },
      ]);
      const locked = new Map<string, Line>();
      for (const at of keys.sort(lineOrder)) {
        locked.set(`${at.branchId} ${at.variantId} ${at.condition}`, await lockLine(tx, at));
      }
      for (const line of found) {
        const out = locked.get(`${line.branch_id} ${source.id} ${line.condition}`);
        const into = locked.get(`${line.branch_id} ${target.id} ${line.condition}`);
        if (out === undefined || into === undefined) throw new Error("studio-merge: a line went unlocked");
        locks.push({ out, into });
      }
      // Then the duplicate's catalog entry, which the merge archives, with its family `FOR SHARE`
      // (ADR-051: entries after branch stock), so a family's archive counts its variants while none merges.
      const [entry] = await tx<{ family_id: string | null }[]>`
        SELECT family_id FROM app.catalog_entry WHERE id = ${source.id}
      `;
      if (entry !== undefined) {
        await lockEntryAndFamily(tx, source.id, entry.family_id);
        // Its draft, which the merge discards, after the entry as Studio's save takes them, and before any
        // reservation a release below locks (ADR-051: catalog versions before reservations).
        await tx`SELECT 1 FROM app.catalog_version WHERE entry_id = ${source.id} AND state = 'draft' FOR UPDATE`;
      }
    }
    const now = await deps.clock.sample(tx);
    const operator = studioActor(request, "mergeVariants", now);
    if ("refusal" in operator) return operator;
    if (preview === undefined || preview.operator_id !== operator.userId) {
      return { refusal: "NOT_FOUND", facts: { param: "preview_id" } };
    }
    const expired = now.epochMicroseconds >= (fromMicros(preview.expires_us) ?? 0n);
    if (expired || !usable || source.version !== preview.source_version || target.version !== preview.target_version) {
      return { refusal: "PREVIEW_STALE" };
    }
    if ((followed?.changeId ?? null) !== preview.source_daily_pack) return { refusal: "PREVIEW_STALE" };
    // The duplicate's lines as locked, each after releasing what reservations past their deadline hold
    // (A05): the preview counted those units free, and a release moves none on hand.
    const pairs: { out: Line; into: Line; units: number; locked: number }[] = [];
    for (const { out, into } of locks) {
      const released = await releaseLapsed(tx, out, now);
      pairs.push({ out: released, into, units: released.on_hand, locked: out.version });
    }
    if (pairs.some(({ out }) => out.reserved + out.pooled > 0)) return { refusal: "UNITS_COMMITTED" };
    // A preview from before ADR-052 kept [branch, version] pairs: it reads as stale.
    const seen = pairs.map(({ out, locked }): [string, Condition, number] => [out.branchId, out.condition, locked]);
    if (JSON.stringify(seen) !== JSON.stringify(preview.lines)) return { refusal: "PREVIEW_STALE" };
    // The preview found the target's lines within the cap with the duplicate's units; past it now, a
    // target's line has moved since.
    if (pairs.some(({ into, units }) => into.on_hand + units > ON_HAND_MAX)) return { refusal: "PREVIEW_STALE" };
    // Read under the target's lock, which a publication or an archive takes first: a version that
    // dropped the condition of units the preview moved makes it stale, as its cap does.
    const takes = await namedEntries(tx, [target.id]);
    const allowsTarget = (condition: Condition) => stockConditionAllowed(takes.get(target.id), condition);
    if (pairs.some(({ out, units }) => units > 0 && !allowsTarget(out.condition))) return { refusal: "PREVIEW_STALE" };
    const moving = registrations.filter((row) => row.variant_id === source.id);
    const sawRegistrations = moving.map((row): [string, number] => [row.id, row.version]);
    if (JSON.stringify(sawRegistrations) !== JSON.stringify(preview.registration_key)) {
      return { refusal: "PREVIEW_STALE" };
    }

    const mergeId = newId("vmg");
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                     movements, registrations, merged_at)
      VALUES (${mergeId}, ${body.preview_id}, ${source.id}, ${target.id}, ${body.reason}, ${operator.userId},
              ${pairs.length * 2}, ${moving.length}, ${at})
    `;
    const recorder = { source: "studio" as const, operatorId: operator.userId, mergeId };
    for (const { out, into, units } of pairs) {
      await move(tx, out, {
        reason: "merge_out",
        delta: { on_hand: -units, free: -units, reserved: 0, pooled: 0, uncovered: 0 },
        recorder,
        key,
        requestId: request.id,
        now,
      });
      await move(tx, into, {
        reason: "merge_in",
        // The units arriving cover the target line's uncovered units first (spec §9).
        delta: { on_hand: units, ...covering(into, units), reserved: 0, pooled: 0 },
        recorder,
        key,
        requestId: request.id,
        now,
      });
    }
    // Each registration of the duplicate moves to the target, as it was; where the branch has the
    // target registered in that condition already, the duplicate's is removed and the target's keeps
    // its own state, so a merge never grants a branch demand it didn't have (ADR-053). Where the
    // target's catalog entry wouldn't take it (registerBranchProducts' rules, read under the target's
    // lock, which a publication or an archive takes first), it is removed too.
    const opened = new Set<string>();
    for (const row of moving) {
      const kept = removedByMerge(row, registrations, target.id, takes.get(target.id)) !== undefined;
      const [changed] = await tx<RegistrationFacts[]>`
        UPDATE app.branch_product
        SET variant_id = ${kept ? row.variant_id : target.id}, state = ${kept ? "removed" : row.state},
            version = version + 1, updated_at = ${at}
        WHERE id = ${row.id}
        RETURNING id, branch_id, variant_id, condition, state, availability, version
      `;
      if (changed === undefined) throw new Error("studio-merge: a locked registration went missing");
      await registrationChanged(tx, changed, { requestId: request.id, now });
      // Moved so that it may grant: its branch may be newly admitted (the predicate decides).
      if (!kept && changed.state === "active" && changed.availability !== "unavailable") opened.add(changed.branch_id);
    }
    const version = source.version + 1;
    await tx`
      UPDATE app.variant SET status = 'merged', merged_into = ${target.id}, version = ${version}, updated_at = ${at}
      WHERE id = ${source.id}
    `;
    if (followed !== null) {
      await endDailyPack(tx, {
        variantId: source.id,
        change: "merged",
        reason: body.reason,
        operatorId: operator.userId,
        requestId: request.id,
        now,
      });
    }
    // The duplicate's catalog entry is archived with it, and a draft of its next version discarded,
    // so it takes no new version, registration or request (ADR-044; db/migrations/0015). The entry's
    // row first, then its draft, the order Studio's save and discard take them in
    // (catalog-entries.ts `lockEntry`), so the two never wait on each other in a cycle.
    const archived = await tx<{ version: number; category_id: string }[]>`
      UPDATE app.catalog_entry SET archived_at = ${at}, version = version + 1, updated_at = ${at}
      WHERE id = ${source.id} AND archived_at IS NULL
      RETURNING version, category_id
    `;
    await tx`UPDATE app.catalog_version SET state = 'discarded' WHERE entry_id = ${source.id} AND state = 'draft'`;
    await audit(tx, {
      actorId: operator.userId,
      action: "catalog.merge",
      targetType: "variant",
      targetId: source.id,
      reason: body.reason,
      requestId: request.id,
      now,
    });
    await outbox(tx, {
      type: "variant.merged",
      aggregateType: "variant",
      aggregateId: source.id,
      aggregateVersion: version,
      requestId: request.id,
      now,
      payload: { merge_id: mergeId, source_variant_id: source.id, target_variant_id: target.id },
    });
    // The entry's archive, as Studio's own archive writes it (T55), for the index and the rechecks.
    for (const entry of archived) {
      await outbox(tx, {
        type: "catalog_entry.archived",
        aggregateType: "catalog_entry",
        aggregateId: source.id,
        aggregateVersion: entry.version,
        requestId: request.id,
        now,
        payload: { entry_id: source.id, kind: "variant", category_id: entry.category_id },
      });
    }
    // Once the merge is written, the branches it newly admits are told (T46): each whose registration
    // moved to the target, of the open requests it is admitted to now; and each the predicate admits to
    // an open request naming the duplicate, which it now reads as the target (`became`). The predicate
    // decides which.
    await dispatchNewlyAdmitted(tx, { branchIds: [...opened], entryIds: [source.id], requestId: request.id, now });
    // A registration the merge ended has its own photos no more: their public copies go (ADR-104), the job rows last.
    await photosMoved(tx, { registrationIds: moving.map((row) => row.id) }, now);
    const [name] = await tx<{ display_name: string | null }[]>`
      SELECT display_name FROM app.app_user WHERE id = ${operator.userId}
    `;
    return {
      ok: {
        status: 201,
        audience: "studio",
        schema: "VariantMerge",
        value: {
          id: mergeId,
          source: ref(source),
          target: ref(target),
          reason: body.reason,
          by: {
            user_id: operator.userId,
            ...(name?.display_name == null ? {} : { display_name: name.display_name }),
          },
          movements: pairs.length * 2,
          merged_at: contractInstant(now.epochMicroseconds),
        },
        now,
      },
    };
  });
}
