// S02 / Vocabulaire (the contract's listStudioVocabulary, getStudioVocabularyTerm, createStudioVocabularyTerm,
// updateStudioVocabularyTerm and retireStudioVocabularyTerm; ai §5.2, §16.2, §17; ADR-041; T1, T6, T7, T9,
// T54, T68; db/migrations/0043; docs/plans/stage-2a-studio-ai.md section 3), for the admin alone: the terms
// Studio approved, as buyers and shops say them, a word for a category, a word for one value of a category's
// schema, or a phrase to clarify between categories. The interpreter's context reads the active ones
// (./guidance-messages.ts `vocabularyIn`); a retired one is kept with its history and read by nothing. A
// term makes no catalog version and enters no search index (ADR-041). Each write is one command (T54): the
// receipt when the operation takes a key, the policy before any lock, the vocabulary's lock (./command.ts
// `lockVocabulary`), the term's row for a change, the clock after the locks (T1), the policy again, the
// checks, then the term with its history row and its audit event (spec §19; ai §16.2).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { MAX_AMOUNT } from "./ai/validate.ts";
import { problem } from "./answers.ts";
import { valuesOf } from "./catalog-entries.ts";
import { attributesFit, type ValueInput } from "./catalog-entry-rules.ts";
import type { Attribute } from "./category-schema.ts";
import {
  audit,
  idempotencyKey,
  ifMatch,
  lockVocabulary,
  requestHash,
  runCommand,
  type Outcome,
  type Receipt,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { send } from "./respond.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

type Kind = "category" | "attribute_value" | "clarify";

/** A term as Studio writes it (the contract's StudioVocabularyTermInput). */
type TermInput =
  | { readonly kind: "category"; readonly phrase: string; readonly category_id: string; readonly reason: string }
  | {
      readonly kind: "attribute_value";
      readonly phrase: string;
      readonly category_id: string;
      readonly value: ValueInput;
      readonly reason: string;
    }
  | { readonly kind: "clarify"; readonly phrase: string; readonly category_ids: string[]; readonly reason: string };

interface CategoryJson {
  readonly id: string;
  readonly name: string;
  readonly parent_id?: string;
}

interface TermRow {
  readonly id: string;
  readonly kind: Kind;
  readonly phrase: string;
  readonly status: "active" | "retired";
  readonly version: number;
  readonly saved_us: string;
  readonly saved_by: string;
  readonly saved_name: string | null;
  readonly category: CategoryJson | null;
  readonly value: ValueInput | null;
  readonly schema: Attribute[] | null;
  readonly categories: CategoryJson[] | null;
}

const instant = (us: string): string => contractInstant(fromMicros(us) ?? 0n);

const operator = (userId: string, name: string | null) => ({
  user_id: userId,
  ...(name === null ? {} : { display_name: name }),
});

/** A category as the term names it: id, name, parent (the contract's Category). */
const categoryJson = (alias: string, tx: postgres.TransactionSql) => tx`
  pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'id', ${tx(alias)}.id, 'name', ${tx(alias)}.name, 'parent_id', ${tx(alias)}.parent_id))`;

/**
 * The terms `rest` selects (a fragment after `WHERE`, on the term `t`, with its order and limit): each with
 * its category or its categories in Studio's order, a value term's value with the schema version it was
 * checked against, which never changes (0014), and its operator's name now.
 */
function termRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>) {
  return tx<TermRow[]>`
    SELECT t.id, t.kind, t.phrase, t.status, t.version,
           (EXTRACT(EPOCH FROM t.saved_at) * 1000000)::int8::text AS saved_us,
           t.saved_by, u.display_name AS saved_name,
           CASE WHEN c.id IS NULL THEN NULL ELSE ${categoryJson("c", tx)} END AS category,
           t.value, s.attributes AS schema,
           CASE WHEN t.category_ids IS NULL THEN NULL
                ELSE (SELECT pg_catalog.jsonb_agg(${categoryJson("k", tx)} ORDER BY ids.place)
                      FROM pg_catalog.unnest(t.category_ids) WITH ORDINALITY AS ids (id, place)
                      JOIN app.category k ON k.id = ids.id) END AS categories
    FROM app.ai_vocabulary_term t
    LEFT JOIN app.app_user u ON u.id = t.saved_by
    LEFT JOIN app.category c ON c.id = t.category_id
    LEFT JOIN app.category_schema s ON s.category_id = t.category_id AND s.number = t.schema_number
    WHERE ${rest}`;
}

/** The contract's StudioVocabularyTerm. */
function termOf(row: TermRow): Record<string, unknown> {
  const fields = {
    kind: row.kind,
    id: row.id,
    version: row.version,
    phrase: row.phrase,
    status: row.status,
    saved_at: instant(row.saved_us),
    saved_by: operator(row.saved_by, row.saved_name),
  };
  if (row.kind === "clarify") return { ...fields, categories: row.categories ?? [] };
  if (row.category === null) throw new Error("studio-vocabulary: a term without its category");
  if (row.kind === "category") return { ...fields, category: row.category };
  if (row.value === null || row.schema === null) throw new Error("studio-vocabulary: a value term without its value");
  const [value] = valuesOf([row.value], row.schema);
  return { ...fields, category: row.category, value };
}

/** The term `termId` as Studio reads it, after a change in the same transaction. */
async function readBack(tx: postgres.TransactionSql, termId: string): Promise<Record<string, unknown>> {
  const [row] = await termRows(tx, tx`t.id = ${termId}`);
  if (row === undefined) throw new Error("studio-vocabulary: the term went missing under its lock");
  return termOf(row);
}

/** What a term's kind keeps beside its phrase, as its row and its history's `term` hold it. */
interface Fields {
  readonly category_id: string | null;
  readonly value: ValueInput | null;
  readonly schema_number: number | null;
  readonly category_ids: string[] | null;
}

type Checked =
  { readonly fields: Fields } | { readonly refusal: "NOT_FOUND" | "INVALID_REQUEST"; readonly param: string };

/**
 * The checks a term passes before it's written, in this order: a category term's category, and a value
 * term's, offered (active, its parents too: `app.category_offered`), else NOT_FOUND naming `category_id`; a
 * clarify term's categories each offered, else NOT_FOUND naming `category_ids`; a value term's value one of
 * the category's latest published schema, a number from 0 to MAX_AMOUNT as an answer's is
 * (./ai/validate.ts), else INVALID_REQUEST naming `value` (a category with none included); the phrase one line the database keeps (`app.is_display_text`), folding to something, and held
 * by no other active term (`self` aside), else INVALID_REQUEST naming `phrase`. Under the vocabulary's lock,
 * so the last check is exact.
 */
async function checked(tx: postgres.TransactionSql, body: TermInput, self: string | null): Promise<Checked> {
  let fields: Fields;
  if (body.kind === "clarify") {
    const [row] = await tx<{ offered: boolean }[]>`
      SELECT pg_catalog.bool_and(app.category_offered(c.id)) AS offered
      FROM pg_catalog.unnest(${body.category_ids}::text[]) AS c (id)`;
    if (row?.offered !== true) return { refusal: "NOT_FOUND", param: "category_ids" };
    fields = { category_id: null, value: null, schema_number: null, category_ids: [...body.category_ids] };
  } else {
    const [row] = await tx<{ offered: boolean }[]>`SELECT app.category_offered(${body.category_id}) AS offered`;
    if (row?.offered !== true) return { refusal: "NOT_FOUND", param: "category_id" };
    if (body.kind === "category") {
      fields = { category_id: body.category_id, value: null, schema_number: null, category_ids: null };
    } else {
      const [schema] = await tx<{ number: number; attributes: Attribute[] }[]>`
        SELECT number, attributes FROM app.category_schema
        WHERE category_id = ${body.category_id} AND state = 'published' ORDER BY number DESC LIMIT 1`;
      const number = body.value.type === "number" ? body.value.value : 0;
      if (
        schema === undefined ||
        !attributesFit([body.value], schema.attributes) ||
        number < 0 ||
        number > MAX_AMOUNT
      ) {
        return { refusal: "INVALID_REQUEST", param: "value" };
      }
      const value: ValueInput = { type: body.value.type, key: body.value.key, value: body.value.value } as ValueInput;
      fields = { category_id: body.category_id, value, schema_number: schema.number, category_ids: null };
    }
  }
  const [phrase] = await tx<{ kept: boolean; held: boolean }[]>`
    SELECT app.is_display_text(${body.phrase}, 60) AND app.fold(${body.phrase}) <> '' AS kept,
           EXISTS (SELECT 1 FROM app.ai_vocabulary_term t
                   WHERE t.status = 'active' AND t.folded = app.fold(${body.phrase})
                     AND t.id IS DISTINCT FROM ${self}::text) AS held`;
  if (phrase?.kept !== true || phrase.held) return { refusal: "INVALID_REQUEST", param: "phrase" };
  return { fields };
}

/** The term as its history keeps each version (`app.ai_vocabulary_change.term`). */
function savedTerm(phrase: string, fields: Fields, status: "active" | "retired"): postgres.JSONValue {
  return {
    phrase,
    status,
    ...(fields.category_id === null ? {} : { category_id: fields.category_id }),
    ...(fields.value === null ? {} : { value: { ...fields.value } }),
    ...(fields.schema_number === null ? {} : { schema_number: fields.schema_number }),
    ...(fields.category_ids === null ? {} : { category_ids: [...fields.category_ids] }),
  };
}

/** One version's history row, with its audit event (spec §19; ai §16.2). */
async function recorded(
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  change: {
    readonly termId: string;
    readonly version: number;
    readonly action: "created" | "changed" | "retired";
    readonly reason: string;
    readonly term: postgres.JSONValue;
    readonly userId: string;
    readonly now: ServerNow;
  },
): Promise<void> {
  await tx`
    INSERT INTO app.ai_vocabulary_change (term_id, version, action, reason, term, changed_by, at)
    VALUES (${change.termId}, ${change.version}, ${change.action}, ${change.reason}, ${tx.json(change.term)},
            ${change.userId}, ${pgInstant(change.now.epochMicroseconds)})`;
  const actions = { created: "create", changed: "update", retired: "retire" } as const;
  await audit(tx, {
    actorId: change.userId,
    action: `ai_vocabulary_term.${actions[change.action]}`,
    targetType: "ai_vocabulary_term",
    targetId: change.termId,
    reason: change.reason,
    requestId: request.id,
    now: change.now,
  });
}

const callerOf = (request: FastifyRequest): string => {
  const actor = request.authenticated?.actor;
  return actor?.kind === "studio" ? actor.userId : "";
};

/**
 * S02 / Vocabulaire (listStudioVocabulary), for the admin: the terms by phrase in French order, then id;
 * by kind, by status, or by the start of the folded phrase (`q` folding to nothing filters nothing). The
 * cursor is the last term served.
 */
export async function listStudioVocabulary(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as { kind?: Kind; status?: string; q?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "listStudioVocabulary", now);
    if ("refusal" in actor) return actor;
    let after = tx`true`;
    if (query.cursor !== undefined) {
      if (!ID.test(query.cursor)) return { invalid: "cursor" } as const;
      const [from] = await tx<{ phrase: string }[]>`
        SELECT phrase FROM app.ai_vocabulary_term WHERE id = ${query.cursor}`;
      if (from === undefined) return { invalid: "cursor" } as const;
      after = tx`(t.phrase COLLATE app.fr, t.id COLLATE "C") > (${from.phrase}::text COLLATE app.fr, ${query.cursor}::text COLLATE "C")`;
    }
    const kind = query.kind === undefined ? tx`true` : tx`t.kind = ${query.kind}`;
    const status = query.status === undefined ? tx`true` : tx`t.status = ${query.status}`;
    const start = query.q === undefined ? tx`true` : tx`pg_catalog.starts_with(t.folded, app.fold(${query.q}))`;
    const rows = await termRows(
      tx,
      tx`${kind} AND ${status} AND ${start} AND ${after}
         ORDER BY t.phrase COLLATE app.fr, t.id COLLATE "C" LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const last = rows.length > limit ? shown.at(-1) : undefined;
    return { page: { items: shown.map(termOf), ...(last === undefined ? {} : { next_cursor: last.id }) } };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  return send(reply, 200, "studio", "StudioVocabularyPage", answer.page);
}

/** S02 / Vocabulaire's term (getStudioVocabularyTerm), for the admin, with its history newest first. */
export async function getStudioVocabularyTerm(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { term_id: termId } = request.params as { term_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "getStudioVocabularyTerm", now);
    if ("refusal" in actor) return actor;
    const [row] = await termRows(tx, tx`t.id = ${termId}`);
    if (row === undefined) return { refusal: "NOT_FOUND" } as const;
    const changes = await tx<
      { version: number; action: string; reason: string; by: string; name: string | null; at_us: string }[]
    >`
      SELECT ch.version, ch.action, ch.reason, ch.changed_by AS by, u.display_name AS name,
             (EXTRACT(EPOCH FROM ch.at) * 1000000)::int8::text AS at_us
      FROM app.ai_vocabulary_change ch LEFT JOIN app.app_user u ON u.id = ch.changed_by
      WHERE ch.term_id = ${termId} ORDER BY ch.version DESC`;
    return {
      detail: {
        term: termOf(row),
        changes: changes.map((change) => ({
          version: change.version,
          action: change.action,
          reason: change.reason,
          by: operator(change.by, change.name),
          at: instant(change.at_us),
        })),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioVocabularyTermDetail", answer.detail);
}

/**
 * S02 / Vocabulaire's « Ajouter » (createStudioVocabularyTerm), an admin's, as one command (T54): the
 * receipt; the policy before any lock; the vocabulary's lock; the clock and the policy after it (T1); the
 * checks (`checked`); the term at version 1, its history's `created` row and its audit event. A retry with
 * the same key answers the term it made.
 */
export async function createStudioVocabularyTerm(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as TermInput;
  const operationId = "createStudioVocabularyTerm";
  const policy = async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const actor = studioActor(request, operationId, await deps.clock.sample(tx));
    return "refusal" in actor ? actor : undefined;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(policy);
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt: Receipt = {
    callerId: callerOf(request),
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: policy,
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    await lockVocabulary(tx);
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, operationId, now);
    if ("refusal" in actor) return actor;
    const found = await checked(tx, body, null);
    if ("refusal" in found) return { refusal: found.refusal, facts: { param: found.param } };
    const { fields } = found;
    const id = newId("voc");
    const at = pgInstant(now.epochMicroseconds);
    // Under the vocabulary's lock no other active term holds the phrase; the unique index decides anyway.
    const made = await tx`
      INSERT INTO app.ai_vocabulary_term (id, kind, phrase, category_id, value, schema_number, category_ids,
                                          status, version, created_at, saved_at, saved_by)
      VALUES (${id}, ${body.kind}, ${body.phrase}, ${fields.category_id},
              ${fields.value === null ? null : tx.json({ ...fields.value })}, ${fields.schema_number},
              ${fields.category_ids}::text[], 'active', 1, ${at}, ${at}, ${actor.userId})
      ON CONFLICT DO NOTHING
      RETURNING 1`;
    if (made.length === 0) return { refusal: "INVALID_REQUEST", facts: { param: "phrase" } };
    await recorded(tx, request, {
      termId: id,
      version: 1,
      action: "created",
      reason: body.reason,
      term: savedTerm(body.phrase, fields, "active"),
      userId: actor.userId,
      now,
    });
    return {
      ok: { status: 201, audience: "studio", schema: "StudioVocabularyTerm", value: await readBack(tx, id), now },
    };
  });
}

/** The term locked for a change: its version, kind and status, or null for none. */
async function lockTerm(
  tx: postgres.TransactionSql,
  termId: string,
): Promise<{ version: number; kind: Kind; status: "active" | "retired"; phrase: string; fields: Fields } | null> {
  const [row] = await tx<
    {
      version: number;
      kind: Kind;
      status: "active" | "retired";
      phrase: string;
      category_id: string | null;
      value: ValueInput | null;
      schema_number: number | null;
      category_ids: string[] | null;
    }[]
  >`
    SELECT version, kind, status, phrase, category_id, value, schema_number, category_ids
    FROM app.ai_vocabulary_term WHERE id = ${termId} FOR NO KEY UPDATE`;
  if (row === undefined) return null;
  const { version, kind, status, phrase, ...fields } = row;
  return { version, kind, status, phrase, fields };
}

/**
 * S02 / Vocabulaire's « Modifier » (updateStudioVocabularyTerm), an admin's, under `If-Match` (T54): the
 * policy before any lock; the vocabulary's lock, then the term's row; the clock and the policy after them
 * (T1); NOT_FOUND for an unknown term (T7), then `If-Match` (missing INVALID_REQUEST, stale
 * VERSION_CONFLICT); a retired term STATE_CONFLICT; another kind INVALID_REQUEST naming `kind`; the checks,
 * its own phrase not counted against it, a value against the schema published now; the term restated whole,
 * one version up, its history's `changed` row and its audit event.
 */
export async function updateStudioVocabularyTerm(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { term_id: termId } = request.params as { term_id: string };
  const body = request.body as TermInput;
  const operationId = "updateStudioVocabularyTerm";
  const expected = ifMatch(request.headers["if-match"]);
  return runCommand(deps, reply, undefined, async (tx): Promise<Outcome> => {
    const first = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    await lockVocabulary(tx);
    const term = await lockTerm(tx, termId);
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, operationId, now);
    if ("refusal" in actor) return actor;
    if (term === null) return { refusal: "NOT_FOUND" };
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (term.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: term.version } };
    if (term.status === "retired") return { refusal: "STATE_CONFLICT" };
    if (term.kind !== body.kind) return { refusal: "INVALID_REQUEST", facts: { param: "kind" } };
    const found = await checked(tx, body, termId);
    if ("refusal" in found) return { refusal: found.refusal, facts: { param: found.param } };
    const { fields } = found;
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      UPDATE app.ai_vocabulary_term
      SET phrase = ${body.phrase}, category_id = ${fields.category_id},
          value = ${fields.value === null ? null : tx.json({ ...fields.value })},
          schema_number = ${fields.schema_number}, category_ids = ${fields.category_ids}::text[],
          version = version + 1, saved_at = ${at}, saved_by = ${actor.userId}
      WHERE id = ${termId}`;
    await recorded(tx, request, {
      termId,
      version: term.version + 1,
      action: "changed",
      reason: body.reason,
      term: savedTerm(body.phrase, fields, "active"),
      userId: actor.userId,
      now,
    });
    return {
      ok: { status: 200, audience: "studio", schema: "StudioVocabularyTerm", value: await readBack(tx, termId), now },
    };
  });
}

/**
 * S02 / Vocabulaire's « Retirer » (retireStudioVocabularyTerm), an admin's, under its key and `If-Match`
 * (T54): the receipt; the policy before any lock; the vocabulary's lock, then the term's row; the clock and
 * the policy after them (T1); NOT_FOUND, `If-Match`; one already retired STATE_CONFLICT; the term retired,
 * one version up, kept with its history (ai §16.2) and read by nothing from then on. A retry with the same
 * key answers the retirement it made.
 */
export async function retireStudioVocabularyTerm(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { term_id: termId } = request.params as { term_id: string };
  const body = request.body as { reason: string };
  const operationId = "retireStudioVocabularyTerm";
  const refusal = async (tx: postgres.TransactionSql): Promise<Refusing> => {
    const actor = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in actor) return actor;
    const [found] = await tx`SELECT 1 FROM app.ai_vocabulary_term WHERE id = ${termId}`;
    return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
  };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(refusal);
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt: Receipt = {
    callerId: callerOf(request),
    operationId,
    key,
    hash: requestHash(request.method, request.url, request.body),
    mayReplay: refusal,
  };
  const expected = ifMatch(request.headers["if-match"]);
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = studioActor(request, operationId, await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    await lockVocabulary(tx);
    const term = await lockTerm(tx, termId);
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, operationId, now);
    if ("refusal" in actor) return actor;
    if (term === null) return { refusal: "NOT_FOUND" };
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (term.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: term.version } };
    if (term.status === "retired") return { refusal: "STATE_CONFLICT" };
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      UPDATE app.ai_vocabulary_term
      SET status = 'retired', version = version + 1, saved_at = ${at}, saved_by = ${actor.userId}
      WHERE id = ${termId}`;
    await recorded(tx, request, {
      termId,
      version: term.version + 1,
      action: "retired",
      reason: body.reason,
      term: savedTerm(term.phrase, term.fields, "retired"),
      userId: actor.userId,
      now,
    });
    return {
      ok: { status: 201, audience: "studio", schema: "StudioVocabularyTerm", value: await readBack(tx, termId), now },
    };
  });
}
