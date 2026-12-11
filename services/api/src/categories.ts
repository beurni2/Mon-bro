// Categories and their attribute schemas (the contract's listStudioCategories, createStudioCategory,
// getStudioCategory, saveCategorySchemaDraft, publishCategorySchema and getCategorySchema; cat §3.1;
// spec §19, §26; S02; ADR-044; T1, T6, T7, T9, T54, T55, T64; docs/plans/stage-2-catalog.md part 1).
//
// Studio's admin creates a category, at most three deep, with an empty draft schema; saves the draft
// of its next schema version; and publishes it, after which it never changes
// (db/migrations/0014_category_schemas.sql). Each change is a command (./command.ts): a creation and a
// publication under an `Idempotency-Key`, a save and a publication under `If-Match` on the category's
// version; the category's row locked (a creation locks nothing: the database's unique index decides
// between two operators naming the same category); the clock after the lock (T1); the policy again
// (T6); then the write with its audit event, and a publication's outbox event (T55). The public read
// gives a category's latest published schema, never a draft, and only for a category that's offered.

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { draftAllowed, fixedBy, type Attribute } from "./category-schema.ts";
import {
  audit,
  idempotencyKey,
  ifMatch,
  outbox,
  requestHash,
  runCommand,
  type Outcome,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { send } from "./respond.ts";
import { studioActor } from "./studio-verification.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";
import { newId } from "./ids.ts";

/** The deepest a category goes (the contract's StudioCategory.depth; db/migrations/0014). */
export const MAX_DEPTH = 3;

/** A schema version as the category's read gives it, its instants in microseconds. */
interface SchemaJson {
  readonly number: number;
  readonly state: "draft" | "published";
  readonly attributes: Attribute[];
  readonly saved_us: string;
  readonly saved_by: string;
  readonly saved_name: string | null;
  readonly published_us: string | null;
  readonly published_by: string | null;
  readonly published_name: string | null;
}

interface CategoryRow {
  readonly id: string;
  readonly name: string;
  readonly parent_id: string | null;
  readonly depth: number;
  readonly version: number;
  readonly updated_us: string;
  readonly entries: number;
  readonly published: SchemaJson | null;
  readonly draft: SchemaJson | null;
}

const operator = (userId: string, name: string | null) => ({
  user_id: userId,
  ...(name === null ? {} : { display_name: name }),
});

const instant = (us: string | null): string => contractInstant(fromMicros(us) ?? 0n);

/** The contract's CategorySchemaVersion. */
function versionOf(schema: SchemaJson): Record<string, unknown> {
  return {
    number: schema.number,
    state: schema.state,
    attributes: schema.attributes,
    saved_at: instant(schema.saved_us),
    saved_by: operator(schema.saved_by, schema.saved_name),
    ...(schema.published_us === null || schema.published_by === null
      ? {}
      : {
          published_at: instant(schema.published_us),
          published_by: operator(schema.published_by, schema.published_name),
        }),
  };
}

/** The contract's StudioCategory. */
function categoryOf(row: CategoryRow): Record<string, unknown> {
  return {
    id: row.id,
    name: row.name,
    ...(row.parent_id === null ? {} : { parent_id: row.parent_id }),
    depth: row.depth,
    ...(row.published === null ? {} : { schema: versionOf(row.published) }),
    ...(row.draft === null ? {} : { draft_schema: versionOf(row.draft) }),
    entries: row.entries,
    version: row.version,
    updated_at: instant(row.updated_us),
  };
}

/** A schema version's columns (`s`) as one JSON object, with its operators' names now (`su`, `pu`). */
const schemaJson = (sql: postgres.Sql | postgres.TransactionSql) => sql`
  pg_catalog.jsonb_build_object(
    'number', s.number, 'state', s.state, 'attributes', s.attributes,
    'saved_us', (EXTRACT(EPOCH FROM s.saved_at) * 1000000)::int8::text,
    'saved_by', s.saved_by, 'saved_name', su.display_name,
    'published_us', (EXTRACT(EPOCH FROM s.published_at) * 1000000)::int8::text,
    'published_by', s.published_by, 'published_name', pu.display_name)`;

/**
 * The categories as Studio reads them, one statement so a category's version and its schemas come
 * from one snapshot: every category (`one` null), or one. Parents before their children, then by
 * name in French order. Entries are Stage 1's products and their active variants until part 2's
 * versions count published and draft entries.
 */
async function categoryRows(sql: postgres.Sql | postgres.TransactionSql, one: string | null): Promise<CategoryRow[]> {
  return sql<CategoryRow[]>`
    SELECT c.id, c.name, c.parent_id, c.depth, c.version,
           (EXTRACT(EPOCH FROM c.updated_at) * 1000000)::int8::text AS updated_us,
           (SELECT count(*)::int FROM app.product p WHERE p.category_id = c.id)
             + (SELECT count(*)::int FROM app.variant v JOIN app.product p ON p.id = v.product_id
                WHERE p.category_id = c.id AND v.status = 'active') AS entries,
           published.version AS published, draft.version AS draft
    FROM app.category c
    LEFT JOIN LATERAL (
      SELECT ${schemaJson(sql)} AS version
      FROM app.category_schema s
      LEFT JOIN app.app_user su ON su.id = s.saved_by
      LEFT JOIN app.app_user pu ON pu.id = s.published_by
      WHERE s.category_id = c.id AND s.state = 'published'
      ORDER BY s.number DESC LIMIT 1
    ) published ON true
    LEFT JOIN LATERAL (
      SELECT ${schemaJson(sql)} AS version
      FROM app.category_schema s
      LEFT JOIN app.app_user su ON su.id = s.saved_by
      LEFT JOIN app.app_user pu ON pu.id = s.published_by
      WHERE s.category_id = c.id AND s.state = 'draft'
    ) draft ON true
    WHERE ${one}::text IS NULL OR c.id = ${one}
    ORDER BY c.depth, c.name COLLATE app.fr, c.id
  `;
}

/**
 * The category locked for a change: its version and its draft's number, or null for none. `FOR NO KEY
 * UPDATE`: a change writes only the version and `updated_at`, so a child created under the category
 * meanwhile (its foreign key's `FOR KEY SHARE`) doesn't wait for it.
 */
async function lockCategory(
  tx: postgres.TransactionSql,
  categoryId: string,
): Promise<{ version: number; draft: number | null } | null> {
  const [row] = await tx<{ version: number; draft: number | null }[]>`
    SELECT c.version,
           (SELECT number FROM app.category_schema s WHERE s.category_id = c.id AND s.state = 'draft') AS draft
    FROM app.category c WHERE c.id = ${categoryId}
    FOR NO KEY UPDATE OF c
  `;
  return row ?? null;
}

/** The category as Studio reads it, after a change in the same transaction. */
async function readBack(tx: postgres.TransactionSql, categoryId: string): Promise<Record<string, unknown>> {
  const [row] = await categoryRows(tx, categoryId);
  if (!row) throw new Error("categories: the category went missing under its lock");
  return categoryOf(row);
}

/** The policy, then the category, so a guessed id learns nothing from a missing header (T7). */
async function refusalBefore(
  deps: Deps,
  request: FastifyRequest,
  operationId: string,
  categoryId: string,
  tx: postgres.TransactionSql,
): Promise<Refusing> {
  const actor = studioActor(request, operationId, await deps.clock.sample(tx));
  if ("refusal" in actor) return actor;
  const [found] = await tx`SELECT 1 FROM app.category WHERE id = ${categoryId}`;
  return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
}

export async function listStudioCategories(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const answer = await deps.sql.begin(async (tx) => {
    const actor = studioActor(request, "listStudioCategories", await deps.clock.sample(tx));
    if ("refusal" in actor) return actor;
    return { rows: await categoryRows(tx, null) };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioCategoryList", { items: answer.rows.map(categoryOf) });
}

export async function getStudioCategory(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { category_id: categoryId } = request.params as { category_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const actor = studioActor(request, "getStudioCategory", await deps.clock.sample(tx));
    if ("refusal" in actor) return actor;
    const [row] = await categoryRows(tx, categoryId);
    return row === undefined ? { refusal: "NOT_FOUND" as const } : { row };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioCategory", categoryOf(answer.row));
}

/** A receipt's caller: the Studio session's account (the route's onRequest let only one through). */
function callerOf(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "studio" ? actor.userId : "";
}

export async function createStudioCategory(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { name: string; parent_id?: string };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerOf(request),
    operationId: "createStudioCategory",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: postgres.TransactionSql): Promise<Refusing> => {
      const actor = studioActor(request, "createStudioCategory", await deps.clock.sample(tx));
      return "refusal" in actor ? actor : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "createStudioCategory", now);
    if ("refusal" in actor) return actor;
    const parentId = body.parent_id ?? null;
    if (parentId !== null) {
      const [parent] = await tx<{ depth: number }[]>`SELECT depth FROM app.category WHERE id = ${parentId}`;
      if (!parent) return { refusal: "NOT_FOUND", facts: { param: "parent_id" } };
      if (parent.depth >= MAX_DEPTH) return { refusal: "INVALID_REQUEST", facts: { param: "parent_id" } };
    }
    const id = newId("cat");
    const at = pgInstant(now.epochMicroseconds);
    // A sibling of the same folded name (0014's unique index) writes nothing; nor does anything else
    // the indexes refuse, of which the new id can't be part.
    const made = await tx`
      INSERT INTO app.category (id, name, parent_id, active, created_at, updated_at)
      VALUES (${id}, ${body.name}, ${parentId}, true, ${at}, ${at})
      ON CONFLICT DO NOTHING
      RETURNING 1
    `;
    if (made.length === 0) return { refusal: "INVALID_REQUEST", facts: { param: "name" } };
    await tx`
      INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
      VALUES (${id}, 1, 'draft', '[]'::jsonb, ${at}, ${actor.userId})
    `;
    await audit(tx, {
      actorId: actor.userId,
      action: "category.create",
      targetType: "category",
      targetId: id,
      reason: null,
      requestId: request.id,
      now,
    });
    return { ok: { status: 201, audience: "studio", schema: "StudioCategory", value: await readBack(tx, id), now } };
  });
}

export async function saveCategorySchemaDraft(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { category_id: categoryId } = request.params as { category_id: string };
  const body = request.body as { attributes: Attribute[] };
  const expected = ifMatch(request.headers["if-match"]);
  return runCommand(deps, reply, undefined, async (tx): Promise<Outcome> => {
    // The policy before any lock, so a role it refuses holds nothing; again after the lock (T54).
    const first = studioActor(request, "saveCategorySchemaDraft", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const locked = await lockCategory(tx, categoryId);
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "saveCategorySchemaDraft", now);
    if ("refusal" in actor) return actor;
    if (locked === null) return { refusal: "NOT_FOUND" };
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (locked.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
    const published = await tx<{ attributes: Attribute[] }[]>`
      SELECT attributes FROM app.category_schema
      WHERE category_id = ${categoryId} AND state = 'published'
      ORDER BY number
    `;
    if (!draftAllowed(body.attributes, fixedBy(published.map((row) => row.attributes)))) {
      return { refusal: "INVALID_REQUEST", facts: { param: "attributes" } };
    }
    const at = pgInstant(now.epochMicroseconds);
    const attributes = tx.json(body.attributes);
    if (locked.draft === null) {
      await tx`
        INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by)
        SELECT ${categoryId}, COALESCE(max(number), 0) + 1, 'draft', ${attributes}, ${at}, ${actor.userId}
        FROM app.category_schema WHERE category_id = ${categoryId}
      `;
    } else {
      await tx`
        UPDATE app.category_schema SET attributes = ${attributes}, saved_at = ${at}, saved_by = ${actor.userId}
        WHERE category_id = ${categoryId} AND number = ${locked.draft}
      `;
    }
    await tx`UPDATE app.category SET version = version + 1, updated_at = ${at} WHERE id = ${categoryId}`;
    await audit(tx, {
      actorId: actor.userId,
      action: "category_schema.save",
      targetType: "category",
      targetId: categoryId,
      reason: null,
      requestId: request.id,
      now,
    });
    return {
      ok: { status: 200, audience: "studio", schema: "StudioCategory", value: await readBack(tx, categoryId), now },
    };
  });
}

export async function publishCategorySchema(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { category_id: categoryId } = request.params as { category_id: string };
  const body = request.body as { draft_number: number; reason?: string };
  const expected = ifMatch(request.headers["if-match"]);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin((tx) => refusalBefore(deps, request, "publishCategorySchema", categoryId, tx));
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerOf(request),
    operationId: "publishCategorySchema",
    key,
    hash: requestHash(request.method, request.url, body),
    // The key reused on a category that doesn't exist answers as that category does (T7).
    mayReplay: (tx: postgres.TransactionSql) => refusalBefore(deps, request, "publishCategorySchema", categoryId, tx),
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // The policy before any lock, so a role it refuses holds nothing; again after the lock (T54).
    const first = studioActor(request, "publishCategorySchema", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const locked = await lockCategory(tx, categoryId);
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "publishCategorySchema", now);
    if ("refusal" in actor) return actor;
    if (locked === null) return { refusal: "NOT_FOUND" };
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (locked.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
    if (locked.draft === null) return { refusal: "STATE_CONFLICT" };
    if (locked.draft !== body.draft_number) return { refusal: "INVALID_REQUEST", facts: { param: "draft_number" } };
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      UPDATE app.category_schema SET state = 'published', published_at = ${at}, published_by = ${actor.userId}
      WHERE category_id = ${categoryId} AND number = ${locked.draft}
    `;
    const after = locked.version + 1;
    await tx`UPDATE app.category SET version = ${after}, updated_at = ${at} WHERE id = ${categoryId}`;
    await audit(tx, {
      actorId: actor.userId,
      action: "category_schema.publish",
      targetType: "category",
      targetId: categoryId,
      reason: body.reason ?? null,
      requestId: request.id,
      now,
    });
    await outbox(tx, {
      type: "category_schema.published",
      aggregateType: "category",
      aggregateId: categoryId,
      aggregateVersion: after,
      requestId: request.id,
      now,
      payload: { category_id: categoryId, number: locked.draft },
    });
    return {
      ok: { status: 201, audience: "studio", schema: "StudioCategory", value: await readBack(tx, categoryId), now },
    };
  });
}

/**
 * A category's latest published schema (public; cat §3.1, ai §5.2: the composer's manual form and
 * the filters): NOT_FOUND for a category that isn't offered (app.category_offered: it and every
 * category above it active) or has no published version. Never a draft.
 */
export async function getCategorySchema(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { category_id: categoryId } = request.params as { category_id: string };
  const [row] = await deps.sql<{ number: number; attributes: Attribute[] }[]>`
    SELECT s.number, s.attributes
    FROM app.category_schema s
    WHERE s.category_id = ${categoryId} AND s.state = 'published' AND app.category_offered(s.category_id)
    ORDER BY s.number DESC LIMIT 1
  `;
  if (!row) return problem(reply, "NOT_FOUND");
  return send(reply, 200, "everyone", "CategorySchema", {
    category_id: categoryId,
    version: row.number,
    attributes: row.attributes,
  });
}
