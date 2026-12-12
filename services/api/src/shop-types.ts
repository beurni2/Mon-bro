// Shop types, as Studio manages them (the contract's listStudioShopTypes, createShopType,
// updateShopType and previewShopType; cat §2.1, §3.1, §5.1; S02 / Types de boutique; T1, T6, T7, T9,
// T54, T65; docs/plans/stage-2-catalog.md part 4).
//
// A type is navigation: the categories (with those under them) and the families (with their
// variants) a merchant browses when choosing products in Mes produits. It grants nothing: no
// eligibility, request or count of demand reads it (T65), and changing one registers or unregisters
// nothing (cat §5.1). Studio's admin alone reads and writes them (T6). A creation is a command under
// an `Idempotency-Key`, a change one under `If-Match`; each takes shop types' advisory lock
// (command.ts `lockShopTypes`), so writes come one at a time, a change the type's row too, with the
// policy before the locks and again after them with the clock (T1, T54). The database's unique index
// on the folded name refuses a name another type has. Neither takes another row's lock, so a type
// stands outside ADR-051's order: its join rows' foreign keys take only key-share locks, which nothing
// a category or an entry ever holds blocks. Names are folded by `app.fold`, as the index folds them.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { countFound, folded } from "./catalog-search.ts";
import {
  audit,
  idempotencyKey,
  ifMatch,
  lockShopTypes,
  requestHash,
  runCommand,
  type Outcome,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { send } from "./respond.ts";
import { studioActor } from "./studio-verification.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Sql = postgres.Sql | postgres.TransactionSql;

interface TypeRow {
  readonly id: string;
  readonly name: string;
  readonly category_ids: string[];
  readonly families: { id: string; title: string }[];
  readonly version: number;
  readonly updated_us: string;
}

/**
 * The types as Studio reads them, by name in French order, then id (all, or the one `id`): their
 * categories by name, their families by Studio's current title (the draft's, else the latest
 * published version's, else the last one's: a family discarded before any publication).
 */
async function typeRows(sql: Sql, id: string | null): Promise<TypeRow[]> {
  return sql<TypeRow[]>`
    SELECT t.id, t.name, t.version,
           (EXTRACT(EPOCH FROM t.updated_at) * 1000000)::int8::text AS updated_us,
           ARRAY(SELECT c.id FROM app.shop_type_category tc JOIN app.category c ON c.id = tc.category_id
                 WHERE tc.shop_type_id = t.id ORDER BY c.name COLLATE app.fr, c.id) AS category_ids,
           COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', f.id, 'title', f.title)
                                                 ORDER BY f.title COLLATE app.fr, f.id)
                     FROM (SELECT tf.family_id AS id,
                                  (SELECT v.title FROM app.catalog_version v WHERE v.entry_id = tf.family_id
                                   ORDER BY v.state = 'draft' DESC, v.state = 'published' DESC, v.number DESC
                                   LIMIT 1) AS title
                           FROM app.shop_type_family tf WHERE tf.shop_type_id = t.id) f),
                    '[]'::jsonb) AS families
    FROM app.shop_type t
    WHERE (${id}::text IS NULL OR t.id = ${id})
    ORDER BY t.name COLLATE app.fr, t.id
  `;
}

/** The contract's StudioShopType. */
function studioTypeOf(row: TypeRow): Record<string, unknown> {
  return {
    id: row.id,
    name: row.name,
    category_ids: row.category_ids,
    families: row.families,
    version: row.version,
    updated_at: contractInstant(fromMicros(row.updated_us) ?? 0n),
  };
}

async function readBack(tx: postgres.TransactionSql, id: string): Promise<Record<string, unknown>> {
  const [row] = await typeRows(tx, id);
  if (row === undefined) throw new Error("shop-types: a type written in this transaction can't be read back");
  return studioTypeOf(row);
}

/** A receipt's caller: the Studio session's account (the route's onRequest let only one through). */
function callerOf(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "studio" ? actor.userId : "";
}

/** A Postgres error's SQLSTATE, if it has one. */
function sqlState(error: unknown): string | undefined {
  return error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : undefined;
}

/**
 * What a write names, checked: each category one, each family a family's entry, and a family not on
 * the type yet (`kept` lists those that are) not archived (an archive, a merge, or a draft discarded
 * before any publication), since an archived entry takes nothing new (cat §2.3). A draft family may be
 * added: the public reads leave it out until it's published. INVALID_REQUEST naming the field. Read
 * without the entries' locks: an archive committing meanwhile may leave an archived family on a type,
 * as an archive after the write does, and the public reads leave it out at each read
 * (`catalog-search.ts`: only what `app.catalog_search` holds).
 */
async function refusedIds(
  tx: postgres.TransactionSql,
  categoryIds: readonly string[] | undefined,
  familyIds: readonly string[] | undefined,
  kept: readonly string[],
): Promise<Refusing> {
  if (categoryIds !== undefined && categoryIds.length > 0) {
    const [found] = await tx<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.category WHERE id = ANY(${categoryIds as string[]}::text[])`;
    if (found?.n !== categoryIds.length) return { refusal: "INVALID_REQUEST", facts: { param: "category_ids" } };
  }
  if (familyIds !== undefined && familyIds.length > 0) {
    const [found] = await tx<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.catalog_entry
      WHERE id = ANY(${familyIds as string[]}::text[]) AND kind = 'family'
        AND (archived_at IS NULL OR id = ANY(${kept as string[]}::text[]))`;
    if (found?.n !== familyIds.length) return { refusal: "INVALID_REQUEST", facts: { param: "family_ids" } };
  }
  return undefined;
}

/** Writes what the type shows, in place of what it showed, for the fields given. */
async function writeShown(
  tx: postgres.TransactionSql,
  id: string,
  categoryIds: readonly string[] | undefined,
  familyIds: readonly string[] | undefined,
): Promise<void> {
  if (categoryIds !== undefined) {
    await tx`DELETE FROM app.shop_type_category WHERE shop_type_id = ${id}`;
    await tx`
      INSERT INTO app.shop_type_category (shop_type_id, category_id)
      SELECT ${id}, c FROM pg_catalog.unnest(${categoryIds as string[]}::text[]) AS c`;
  }
  if (familyIds !== undefined) {
    await tx`DELETE FROM app.shop_type_family WHERE shop_type_id = ${id}`;
    await tx`
      INSERT INTO app.shop_type_family (shop_type_id, family_id)
      SELECT ${id}, f FROM pg_catalog.unnest(${familyIds as string[]}::text[]) AS f`;
  }
}

export async function listStudioShopTypes(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const answer = await deps.sql.begin(async (tx) => {
    const actor = studioActor(request, "listStudioShopTypes", await deps.clock.sample(tx));
    if ("refusal" in actor) return actor;
    return { rows: await typeRows(tx, null) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioShopTypeList", { items: answer.rows.map(studioTypeOf) });
}

interface TypeBody {
  readonly name?: string;
  readonly category_ids?: string[];
  readonly family_ids?: string[];
  readonly reason?: string;
}

/**
 * A new type (createShopType; S02): its receipt; the policy; shop types' lock; the clock; the policy
 * again; a name with nothing to fold, or one another type has as `app.fold` folds it,
 * INVALID_REQUEST naming `name`; the ids checked (`refusedIds`); the type, what it shows, the audit
 * event with the optional reason. No outbox event: nothing consumes one.
 */
export async function createShopType(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const body = request.body as Required<Omit<TypeBody, "reason">> & Pick<TypeBody, "reason">;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerOf(request),
    operationId: "createShopType",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: postgres.TransactionSql): Promise<Refusing> => {
      const actor = studioActor(request, "createShopType", await deps.clock.sample(tx));
      return "refusal" in actor ? actor : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // The policy before the lock, so a role it refuses holds nothing; again after it (T54).
    const first = studioActor(request, "createShopType", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    await lockShopTypes(tx);
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "createShopType", now);
    if ("refusal" in actor) return actor;
    if ((await folded(tx, body.name)) === "") return { refusal: "INVALID_REQUEST", facts: { param: "name" } };
    const refused = await refusedIds(tx, body.category_ids, body.family_ids, []);
    if (refused) return refused;
    const id = newId("sht");
    const at = pgInstant(now.epochMicroseconds);
    // A type of the same folded name (0016's unique index) writes nothing: under the lock, any other
    // operator's has committed.
    const made = await tx`
      INSERT INTO app.shop_type (id, name, version, created_at, updated_at)
      VALUES (${id}, ${body.name}, 1, ${at}, ${at})
      ON CONFLICT DO NOTHING
      RETURNING 1
    `;
    if (made.length === 0) return { refusal: "INVALID_REQUEST", facts: { param: "name" } };
    await writeShown(tx, id, body.category_ids, body.family_ids);
    await audit(tx, {
      actorId: actor.userId,
      action: "shop_type.create",
      targetType: "shop_type",
      targetId: id,
      reason: body.reason ?? null,
      requestId: request.id,
      now,
    });
    return { ok: { status: 201, audience: "studio", schema: "StudioShopType", value: await readBack(tx, id), now } };
  });
}

/**
 * A change (updateShopType; S02): the policy before the locks; shop types' lock, then the type's row
 * `FOR NO KEY UPDATE`; the clock; the policy again; NOT_FOUND; `If-Match` (missing, INVALID_REQUEST; stale,
 * VERSION_CONFLICT); the checks as a creation's, a family already on the type kept though archived
 * since; each field given replacing the old one; the version raised; the audit event.
 */
export async function updateShopType(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { shop_type_id: id } = request.params as { shop_type_id: string };
  const body = request.body as TypeBody;
  const expected = ifMatch(request.headers["if-match"]);
  return runCommand(deps, reply, undefined, async (tx): Promise<Outcome> => {
    const first = studioActor(request, "updateShopType", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    await lockShopTypes(tx);
    const [locked] = await tx<{ version: number }[]>`
      SELECT version FROM app.shop_type WHERE id = ${id} FOR NO KEY UPDATE`;
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "updateShopType", now);
    if ("refusal" in actor) return actor;
    if (locked === undefined) return { refusal: "NOT_FOUND" };
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (locked.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
    if (body.name !== undefined && (await folded(tx, body.name)) === "") {
      return { refusal: "INVALID_REQUEST", facts: { param: "name" } };
    }
    const kept = await tx<{ family_id: string }[]>`
      SELECT family_id FROM app.shop_type_family WHERE shop_type_id = ${id}`;
    const refused = await refusedIds(
      tx,
      body.category_ids,
      body.family_ids,
      kept.map((row) => row.family_id),
    );
    if (refused) return refused;
    const at = pgInstant(now.epochMicroseconds);
    try {
      await tx`
        UPDATE app.shop_type
        SET name = COALESCE(${body.name ?? null}, name), version = version + 1, updated_at = ${at}
        WHERE id = ${id}`;
    } catch (error) {
      // Another type of the same folded name (0016's unique index): the command stops here, rolled back.
      if (sqlState(error) === "23505") return { refusal: "INVALID_REQUEST", facts: { param: "name" } };
      throw error;
    }
    await writeShown(tx, id, body.category_ids, body.family_ids);
    await audit(tx, {
      actorId: actor.userId,
      action: "shop_type.update",
      targetType: "shop_type",
      targetId: id,
      reason: body.reason ?? null,
      requestId: request.id,
      now,
    });
    return { ok: { status: 200, audience: "studio", schema: "StudioShopType", value: await readBack(tx, id), now } };
  });
}

/**
 * What a merchant choosing this type would browse (previewShopType; S02): the type; its offered
 * categories, by name; its published families and variants, counted as `searchCatalog` with
 * `shop_type_id` counts them, at this read. NOT_FOUND for no type.
 */
export async function previewShopType(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { shop_type_id: id } = request.params as { shop_type_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "previewShopType", now);
    if ("refusal" in actor) return actor;
    const [row] = await typeRows(tx, id);
    if (row === undefined) return { refusal: "NOT_FOUND" as const };
    const categories = await tx<{ id: string; name: string; parent_id: string | null }[]>`
      SELECT c.id, c.name, c.parent_id FROM app.shop_type_category tc JOIN app.category c ON c.id = tc.category_id
      WHERE tc.shop_type_id = ${id} AND app.category_offered(c.id)
      ORDER BY c.name COLLATE app.fr, c.id`;
    return { row, categories, counts: await countFound(tx, { shop_type_id: id }), now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "ShopTypePreview", {
    shop_type: studioTypeOf(answer.row),
    categories: answer.categories.map((category) => ({
      id: category.id,
      name: category.name,
      ...(category.parent_id === null ? {} : { parent_id: category.parent_id }),
    })),
    families: answer.counts.families,
    variants: answer.counts.variants,
    server_time: contractInstant(answer.now.epochMicroseconds),
  });
}
