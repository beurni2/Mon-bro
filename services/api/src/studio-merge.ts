// Studio's variant merges (the contract's previewVariantMerge and mergeVariants; spec §19, §26; ux
// §27; S02; T1, T22, T24, T54, T55, T59; docs/plans/stage-1-stock.md).
//
// A preview counts what merging a duplicate into another variant would touch: the branches that hold
// its units, its stock lines and their units, for the operator who made it, for PREVIEW_MINUTES. The
// merge is a command (./command.ts): its receipt; both variants locked, then the duplicate's lines and
// the target's at those branches, in the ledger's order (./stock-ledger.ts); the clock; the policy;
// the preview checked again; then, at each branch, a `merge_out` emptying the duplicate's line and a
// `merge_in` adding its units to the target's, the duplicate marked merged into the target, the
// merge's row, its audit event and its outbox event, together. Nothing that names the duplicate is
// rewritten: its movements and proposals keep it (spec §26: a merge can't change an agreement).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { lockEntryAndFamily } from "./catalog-entries.ts";
import { audit, idempotencyKey, outbox, requestHash, runCommand, type Outcome } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { lineOrder, lockLine, lockVariants, move, ON_HAND_MAX, type Line, type VariantLock } from "./stock-ledger.ts";
import { PREVIEW_MINUTES } from "./studio-geography.ts";
import { studioActor } from "./studio-verification.ts";
import { contractInstant, fromMicros, later, pgInstant } from "./time/instants.ts";

interface SourceLine {
  branch_id: string;
  version: number;
  on_hand: number;
  reserved: number;
  pooled: number;
}

/** The duplicate's lines (those a movement made), by branch in code-point order (./stock-ledger.ts). */
async function sourceLines(tx: postgres.TransactionSql, variantId: string): Promise<SourceLine[]> {
  return tx<SourceLine[]>`
    SELECT branch_id, version, on_hand, reserved, pooled FROM app.branch_stock
    WHERE variant_id = ${variantId} AND version >= 1
    ORDER BY branch_id COLLATE "C"
  `;
}

/** Whether, at a branch, the duplicate's units would take the target's line past the ledger's cap. */
async function pastTheCap(
  tx: postgres.TransactionSql,
  targetId: string,
  lines: readonly SourceLine[],
): Promise<boolean> {
  const held = await tx<{ branch_id: string; on_hand: number }[]>`
    SELECT branch_id, on_hand FROM app.branch_stock
    WHERE variant_id = ${targetId} AND branch_id = ANY(${lines.map((line) => line.branch_id)})
  `;
  const at = new Map(held.map((row) => [row.branch_id, row.on_hand]));
  return lines.some((line) => (at.get(line.branch_id) ?? 0) + line.on_hand > ON_HAND_MAX);
}

/** The lines as a preview keeps them, to tell whether any was made, moved or gone since. */
const linesKey = (lines: readonly SourceLine[]): [string, number][] =>
  lines.map((line) => [line.branch_id, line.version]);

const ref = (variant: VariantLock) => ({ id: variant.id, label: variant.label });

/**
 * Previews merging a duplicate into another variant (previewVariantMerge; S02, ux §27). Both are
 * active and different: the same one twice is INVALID_REQUEST naming `target_variant_id`; one missing,
 * merged or archived NOT_FOUND naming it (as a match to one answers, and Studio's merge page reads).
 * Units reserved or pooled on the duplicate are UNITS_COMMITTED: those promises point at it (T22).
 * A target's line that would pass the ledger's cap with the duplicate's units is INVALID_REQUEST naming
 * `source_variant_id`.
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
    const lines = await sourceLines(tx, source.id);
    if (lines.some((line) => line.reserved + line.pooled > 0)) return { refusal: "UNITS_COMMITTED" };
    // A target's line can't pass the ledger's cap: its units and the duplicate's together.
    if (await pastTheCap(tx, target.id, lines))
      return { refusal: "INVALID_REQUEST", facts: { param: "source_variant_id" } };
    const branches = lines.filter((line) => line.on_hand > 0).length;
    const units = lines.reduce((sum, line) => sum + line.on_hand, 0);
    const id = newId("vmp");
    const expires = later(now, PREVIEW_MINUTES * 60_000);
    await tx`
      INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id, source_version,
                                             target_version, branches, stock_lines, units, lines, created_at,
                                             expires_at)
      VALUES (${id}, ${operator.userId}, ${source.id}, ${target.id}, ${source.version}, ${target.version},
              ${branches}, ${lines.length}, ${units}, ${tx.json(linesKey(lines))},
              ${pgInstant(now.epochMicroseconds)}, ${pgInstant(expires)})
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
          affected: { branches, stock_lines: lines.length, units },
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
  lines: [string, number][];
  expires_us: string;
}

/**
 * Merges a duplicate into another variant (mergeVariants; S02), from the operator's own preview: one
 * that's missing or another operator's is NOT_FOUND naming `preview_id`; expired, or a variant that
 * changed since, PREVIEW_STALE; units reserved or pooled on the duplicate now, UNITS_COMMITTED; a line
 * of the duplicate made, moved or gone since, or a target's line grown past what the cap leaves for the
 * duplicate's units, PREVIEW_STALE.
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
             (EXTRACT(EPOCH FROM expires_at) * 1000000)::int8::text AS expires_us
      FROM app.variant_merge_preview WHERE id = ${body.preview_id}
    `;
    // The locks: both variants whole, then, once no movement can make or move a line of the duplicate,
    // its lines and the target's at those branches, by branch and then variant.
    const variants =
      preview === undefined
        ? new Map<string, VariantLock>()
        : await lockVariants(tx, [preview.source_variant_id, preview.target_variant_id], "update");
    const source = preview === undefined ? undefined : variants.get(preview.source_variant_id);
    const target = preview === undefined ? undefined : variants.get(preview.target_variant_id);
    const usable = source?.status === "active" && target?.status === "active";
    const found = usable ? await sourceLines(tx, source.id) : [];
    const pairs: { out: Line; into: Line; units: number }[] = [];
    if (usable) {
      const keys = found.flatMap((line) => [
        { branchId: line.branch_id, variantId: source.id },
        { branchId: line.branch_id, variantId: target.id },
      ]);
      const locked = new Map<string, Line>();
      for (const at of keys.sort(lineOrder)) {
        locked.set(`${at.branchId} ${at.variantId}`, await lockLine(tx, at.branchId, at.variantId));
      }
      for (const line of found) {
        const out = locked.get(`${line.branch_id} ${source.id}`);
        const into = locked.get(`${line.branch_id} ${target.id}`);
        if (out === undefined || into === undefined) throw new Error("studio-merge: a line went unlocked");
        pairs.push({ out, into, units: out.on_hand });
      }
      // Then the duplicate's catalog entry, which the merge archives, with its family `FOR SHARE`
      // (ADR-051: entries after branch stock), so a family's archive counts its variants while none merges.
      const [entry] = await tx<{ family_id: string | null }[]>`
        SELECT family_id FROM app.catalog_entry WHERE id = ${source.id}
      `;
      if (entry !== undefined) await lockEntryAndFamily(tx, source.id, entry.family_id);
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
    if (pairs.some(({ out }) => out.reserved + out.pooled > 0)) return { refusal: "UNITS_COMMITTED" };
    const seen = pairs.map(({ out }): [string, number] => [out.branchId, out.version]);
    if (JSON.stringify(seen) !== JSON.stringify(preview.lines)) return { refusal: "PREVIEW_STALE" };
    // The preview found the target's lines within the cap with the duplicate's units; past it now, a
    // target's line has moved since.
    if (pairs.some(({ into, units }) => into.on_hand + units > ON_HAND_MAX)) return { refusal: "PREVIEW_STALE" };

    const mergeId = newId("vmg");
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                     movements, merged_at)
      VALUES (${mergeId}, ${body.preview_id}, ${source.id}, ${target.id}, ${body.reason}, ${operator.userId},
              ${pairs.length * 2}, ${at})
    `;
    const recorder = { source: "studio" as const, operatorId: operator.userId, mergeId };
    for (const { out, into, units } of pairs) {
      await move(tx, out, {
        reason: "merge_out",
        delta: { on_hand: -units, free: -units, reserved: 0, pooled: 0 },
        recorder,
        key,
        requestId: request.id,
        now,
      });
      await move(tx, into, {
        reason: "merge_in",
        delta: { on_hand: units, free: units, reserved: 0, pooled: 0 },
        recorder,
        key,
        requestId: request.id,
        now,
      });
    }
    const version = source.version + 1;
    await tx`
      UPDATE app.variant SET status = 'merged', merged_into = ${target.id}, version = ${version}, updated_at = ${at}
      WHERE id = ${source.id}
    `;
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
