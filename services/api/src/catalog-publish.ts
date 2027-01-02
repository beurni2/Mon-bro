// Publishing and archiving catalog entries (the contract's previewCatalogPublish,
// publishCatalogEntry, previewCatalogArchive and archiveCatalogEntry; cat §2.3, §3.2, §11.1; spec §19,
// §26; S02; ADR-044, ADR-051; T1, T6, T7, T9, T24, T54, T55, T64, T72; docs/plans/stage-2-catalog.md
// section 3).
//
// A publication checks the draft (./catalog-checks.ts) and publishes it as saved. At an entry's first
// publication it also makes the entry's Stage 1 row under the entry's own id, so Stage 1's
// stock, merges and proposals reach it at once (cat §3.2: exact lookup before any index job): a
// family's `app.product` (its title as the name, cut to Stage 1's 80 characters), a variant's
// `app.variant` (its title as the label; its brand, grade, pack, stated attributes as specs, and the
// equivalence key with its model). Stage 1's own refusals (a product's folded name in the category, a
// variant's key, an active variant's label) are the duplicates check's half no operator can resolve.
// A later publication that changes a variant's title changes its Stage 1 label and search text with
// it, nothing else (the pack and what makes it comparable can't change once published).
//
// An archive comes from a preview the operator made, counted then and checked again (ux §27): the
// entry archived, its draft discarded, a variant's Stage 1 row archived (no new stock or price; what's
// on hand stays counted) and its following in Le Prix du Jour ended (./daily-packs.ts), a family's variants
// left published. Nothing else is deleted.
//
// Locks, in ADR-051's order: a variant's Stage 1 row (`FOR UPDATE`, as a merge takes it), for an archive
// its row in Le Prix du Jour (`FOR UPDATE`; ADR-071), then the entry (`FOR NO KEY UPDATE`) with, for a variant, its family (`FOR SHARE`, so a family's save,
// publication or archive and the variant's publication or archive wait for each other), in code-point
// order, then, for a publication, the category (`FOR NO KEY UPDATE`, so a schema publication and two
// publications in one category take turns, and the probable duplicates each reads are what's
// published); the clock after them (T1). A first publication's Stage 1 row is new, so nothing locks it
// beforehand: its insert waits at most `STAGE_ONE_WAIT` for another transaction writing the same name,
// key or label (`stageOneWrite`), so a publication holding entries and a category never sits waiting
// for a variant's writer, which may itself wait for that category (Studio's accept).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import { CATALOG_TEXT_MAX, packOf } from "./catalog.ts";
import {
  failedChecks,
  runChecks,
  sameFamilyName,
  sameVariant,
  squeezed,
  type CheckResult,
  type FamilyFacts,
} from "./catalog-checks.ts";
import {
  callerOf,
  contentOf,
  entriesById,
  latestSchema,
  lockEntryAndFamily,
  operator,
  publicCard,
  publishedVariants,
  readBack,
  refusalBefore,
  type EntryRow,
  type Kind,
  type VersionJson,
} from "./catalog-entries.ts";
import { valueDisplay, type Content } from "./catalog-entry-rules.ts";
import { imageRefused, imagesAllowed } from "./catalog-images.ts";
import { equivalenceKey, fold, searchText, type PackSize, type Spec, type VariantFacts } from "./catalog-text.ts";
import { audit, idempotencyKey, ifMatch, outbox, requestHash, runCommand, type Outcome } from "./command.ts";
import { dailyPack, dailyPackUse, endDailyPack, type DailyPack, type DailyPackUse } from "./daily-packs.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { dispatchNewlyAdmitted } from "./leads.ts";
import { openOffersEndedBy, openPlansNaming, openRequestsNaming } from "./open-requests.ts";
import { heldReservations } from "./reservation-holds.ts";
import { send } from "./respond.ts";
import { lockVariants } from "./stock-ledger.ts";
import { PREVIEW_MINUTES } from "./studio-geography.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, later, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

/** The contract's StudioCatalogEntryRef. */
interface Ref {
  readonly id: string;
  readonly kind: Kind;
  readonly title: string;
}

/** A duplicate the preview lists: `nameable` when the operator may name it different (CatalogPublishDuplicate). */
interface Duplicate extends Ref {
  readonly nameable: boolean;
}

/** An entry's reference, by its latest published title, else its draft's. */
function refOf(row: EntryRow): Ref | null {
  const title = row.published?.title ?? row.draft?.title;
  return title === undefined ? null : { id: row.id, kind: row.kind, title };
}

/** The Stage 1 row a variant's first publication makes (db/migrations/0010 `app.variant`). */
interface StageOneVariant {
  readonly productId: string;
  readonly label: string;
  readonly facts: VariantFacts;
  readonly key: string;
  readonly searchText: string;
}

/**
 * What Stage 1's tables say of a publication: whether they refuse it, the rows in the way, the row a
 * variant's first publication makes, and the search text a variant's new title gives its row.
 */
interface StageOne {
  readonly refused: boolean;
  readonly conflicts: readonly string[];
  readonly variant: StageOneVariant | null;
  readonly retitled: string | null;
}

/** A variant's Stage 1 row, as its search text is built from it. */
interface StageOneRow {
  readonly product_name: string;
  readonly brand: string | null;
  readonly grade: string | null;
  readonly pack_count: number;
  readonly pack_container: string | null;
  readonly size_value: string | null;
  readonly size_unit: PackSize["unit"] | null;
  readonly specs: readonly Spec[];
}

/**
 * Stage 1's half of the duplicates check (docs/plans/stage-2-catalog.md section 3.1). A family's
 * first publication: no other product of the category has its folded name (cut to Stage 1's 80
 * characters; a name that folds to nothing there is refused too). A variant's first publication: no
 * variant has its equivalence key (merged and archived ones included: the key stays unique, FQ78), no
 * active variant its title as label, and the key fits what Stage 1 keeps; while its family isn't
 * published, both are looked for all the same, the key built with the name the family's draft would give its
 * product, so a preview names what's in the way before the family is published for it. A variant's later
 * publication with a new title: no other active variant has it as label; its row's search text is
 * built again from the row's own facts and the new title. A family's later publication, and a
 * variant's that keeps its title, touch no Stage 1 row.
 */
async function stageOne(tx: Tx, row: EntryRow, draft: VersionJson, family: EntryRow | null): Promise<StageOne> {
  const none: StageOne = { refused: false, conflicts: [], variant: null, retitled: null };
  if (row.kind === "family") {
    if (row.published !== null) return none;
    const [hit] = await tx<{ id: string | null; empty: boolean }[]>`
      SELECT (SELECT p.id FROM app.product p
              WHERE p.category_id = ${row.category_id} AND p.id <> ${row.id}
                AND p.name_key = app.fold(app.display_cut(${draft.title}, 80))) AS id,
             app.fold(app.display_cut(${draft.title}, 80)) = '' AS empty
    `;
    if (hit === undefined) throw new Error("catalog-publish: a query of one row answered none");
    return { ...none, refused: hit.id !== null || hit.empty, conflicts: hit.id === null ? [] : [hit.id] };
  }
  if (row.published !== null) {
    if (row.published.title === draft.title) return none;
    const others = await tx<{ id: string }[]>`
      SELECT id FROM app.variant WHERE label = ${draft.title} AND status = 'active' AND id <> ${row.id}
    `;
    const [own] = await tx<StageOneRow[]>`
      SELECT p.name AS product_name, v.brand, v.grade, v.pack_count, v.pack_container,
             v.size_value::text AS size_value, v.size_unit, v.specs
      FROM app.variant v JOIN app.product p ON p.id = v.product_id
      WHERE v.id = ${row.id}
    `;
    if (own === undefined) throw new Error("catalog-publish: a published variant without its Stage 1 row");
    const facts: VariantFacts = {
      productName: own.product_name,
      brand: own.brand ?? undefined,
      model: contentOf(draft).model,
      grade: own.grade ?? undefined,
      pack: packOf(own),
      specs: own.specs,
    };
    return {
      ...none,
      refused: others.length > 0,
      conflicts: others.map((other) => other.id),
      retitled: searchText(facts, draft.title),
    };
  }
  if (row.family_id === null || family === null) return none;
  // A family not published has no product yet, so no row is made ready for the variant, and the check `family` fails;
  // what's in its way is looked for all the same.
  const familyTitle = (family.published ?? family.draft)?.title;
  if (familyTitle === undefined) return none;
  const [product] =
    family.published === null
      ? await tx<{ name: string }[]>`SELECT app.display_cut(${familyTitle}, 80) AS name`
      : await tx<{ name: string }[]>`SELECT name FROM app.product WHERE id = ${row.family_id}`;
  if (product === undefined) throw new Error("catalog-publish: a published family without its Stage 1 product");
  const content = contentOf(draft);
  if (content.pack === undefined) throw new Error("catalog-publish: a variant's draft without its pack");
  // Its stated attributes as Stage 1's specs, in the schema version's order: the label, the value as shown.
  const facts: VariantFacts = {
    productName: product.name,
    brand: content.brand,
    model: content.model,
    grade: content.grade,
    pack: content.pack,
    specs: draft.schema.flatMap((attribute) => {
      const value = content.attributes.find((each) => each.key === attribute.key);
      return value === undefined
        ? []
        : [{ key: value.key, label: attribute.label, value: valueDisplay(attribute, value) }];
    }),
  };
  const key = equivalenceKey(facts);
  const variant: StageOneVariant | null =
    family.published === null
      ? null
      : { productId: row.family_id, label: draft.title, facts, key, searchText: searchText(facts, draft.title) };
  if (key.length > CATALOG_TEXT_MAX) return { ...none, refused: true, variant };
  const hits = await tx<{ id: string }[]>`
    SELECT id FROM app.variant
    WHERE (equivalence_key = ${key} OR (label = ${draft.title} AND status = 'active')) AND id <> ${row.id}
    ORDER BY id
  `;
  return { ...none, refused: hits.length > 0, conflicts: hits.map((hit) => hit.id), variant };
}

/**
 * The probable duplicates' ids, by published title then id: published entries not archived of the
 * draft's kind and category, the entry itself apart, whose latest published version a family's folded
 * names or a variant's exact attributes meet (./catalog-checks.ts). The query narrows them; the pure
 * functions decide.
 */
async function probableDuplicates(tx: Tx, row: EntryRow, content: Content): Promise<Ref[]> {
  const narrowed =
    row.kind === "family"
      ? tx`(app.fold(v.title) = ANY(${[content.title, ...content.aliases].map(fold)}::text[])
            OR EXISTS (SELECT 1 FROM pg_catalog.unnest(v.aliases) AS a (alias)
                       WHERE app.fold(a.alias) = ANY(${[content.title, ...content.aliases].map(fold)}::text[])))`
      : tx`v.pack_count = ${content.pack?.count ?? 0} AND v.generic = ${content.generic === true}
           AND pg_catalog.replace(app.fold(COALESCE(v.brand, '')), ' ', '') = ${squeezed(content.brand)}
           AND (v.model IS NULL OR ${content.model === undefined}
                OR pg_catalog.replace(app.fold(v.model), ' ', '') = ${squeezed(content.model)})
           AND pg_catalog.replace(app.fold(COALESCE(v.grade, '')), ' ', '') = ${squeezed(content.grade)}`;
  const found = await tx<{ id: string }[]>`
    SELECT e.id FROM app.catalog_entry e
    JOIN app.catalog_version v ON v.entry_id = e.id AND v.state = 'published'
    WHERE e.kind = ${row.kind} AND e.category_id = ${row.category_id} AND e.archived_at IS NULL AND e.id <> ${row.id}
      AND v.number = (SELECT max(p.number) FROM app.catalog_version p WHERE p.entry_id = e.id AND p.state = 'published')
      AND ${narrowed}
    ORDER BY v.title COLLATE app.fr, e.id
  `;
  const rows = await entriesById(
    tx,
    found.map((each) => each.id),
  );
  return found.flatMap(({ id }) => {
    const other = rows.get(id);
    if (other === undefined || other.published === null) return [];
    const theirs = contentOf(other.published);
    const same = row.kind === "family" ? sameFamilyName(content, theirs) : sameVariant(content, theirs);
    return same ? [{ id, kind: other.kind, title: other.published.title }] : [];
  });
}

/**
 * A draft checked: each check's result, the duplicates to show (the probable ones, which the operator
 * may name different, then the entries whose Stage 1 rows are in the way, which no one may), and what
 * Stage 1's tables make of it.
 */
interface Checked {
  readonly draft: VersionJson;
  readonly family: EntryRow | null;
  readonly results: CheckResult[];
  readonly probable: readonly Ref[];
  readonly duplicates: readonly Duplicate[];
  readonly stageOne: StageOne;
}

/**
 * The checks on the entry's draft (./catalog-checks.ts), with `notDuplicates` the ids the operator
 * found different. The duplicates shown are the probable ones, then the entries of the Stage 1 rows
 * in the way (refused whatever the operator says).
 */
async function checked(deps: Deps, tx: Tx, row: EntryRow, notDuplicates: ReadonlySet<string>): Promise<Checked> {
  const draft = row.draft;
  if (draft === null) throw new Error("catalog-publish: checking an entry with no draft");
  const content = contentOf(draft);
  const latest = await latestSchema(tx, row.category_id);
  const family = row.family_id === null ? null : ((await entriesById(tx, [row.family_id])).get(row.family_id) ?? null);
  const familyFacts: FamilyFacts | null =
    family === null
      ? null
      : {
          published: family.published === null ? null : contentOf(family.published),
          draft: family.draft === null ? null : contentOf(family.draft),
          archived: family.archived_us !== null,
        };
  const probable = await probableDuplicates(tx, row, content);
  const stage = await stageOne(tx, row, draft, family);
  const shown = new Set(probable.map((ref) => ref.id));
  const extra = stage.conflicts.filter((id) => !shown.has(id));
  const blocking = await entriesById(tx, extra);
  // A probable duplicate the operator may name different, unless Stage 1's rows hold it too.
  const held = new Set(stage.conflicts);
  const duplicates: Duplicate[] = [
    ...probable.map((ref) => ({ ...ref, nameable: !held.has(ref.id) })),
    ...extra.flatMap((id) => {
      const other = blocking.get(id);
      const ref = other === undefined ? null : refOf(other);
      return ref === null ? [] : [{ ...ref, nameable: false }];
    }),
  ];
  const results = runChecks({
    kind: row.kind,
    draft: content,
    followed: { number: draft.schema_version, attributes: draft.schema },
    latest: latest?.number ?? null,
    placeholderAllowed: deps.environment === "dev",
    imageAllowed:
      content.image !== undefined &&
      (await imagesAllowed(tx, [content.image.id, ...(content.more_image_ids ?? [])], row.id)) !== null,
    family: familyFacts,
    firstPublication: row.published === null,
    duplicates: probable.map((ref) => ref.id),
    refusedByStageOne: stage.refused,
    notDuplicates,
  });
  return { draft, family, results, probable, duplicates, stageOne: stage };
}

/**
 * The checks on an entry's draft and its public card as it will read (previewCatalogPublish; S02 /
 * Vérifications, Aperçu mobile; cat §3.2): nothing locked or written. An entry with no draft, or an
 * archived one, answers STATE_CONFLICT.
 */
export async function previewCatalogPublish(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { entry_id: entryId } = request.params as { entry_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "previewCatalogPublish", now);
    if ("refusal" in actor) return actor;
    const row = (await entriesById(tx, [entryId])).get(entryId);
    if (row === undefined) return { refusal: "NOT_FOUND" as const };
    if (row.archived_us !== null || row.draft === null) return { refusal: "STATE_CONFLICT" as const };
    const result = await checked(deps, tx, row, new Set());
    const variants = row.kind === "family" ? await publishedVariants(tx, row.id) : [];
    return { row, result, variants, now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  const { row, result, variants, now } = answer;
  const card = publicCard(
    {
      id: row.id,
      kind: row.kind,
      category_id: row.category_id,
      family_id: row.family_id,
      archived: false,
      // As the public read will name it: the family's published title, or its draft's before that.
      family_title: result.family?.published?.title ?? row.family_title,
      merged_id: null,
      merged_title: null,
    },
    result.draft,
    variants,
    deps.storage,
    true,
  );
  if (card === null) throw new Error("catalog-publish: a variant's draft without its family's title");
  return send(reply, 200, "studio", "CatalogPublishPreview", {
    entry_id: row.id,
    draft_number: result.draft.number,
    checks: result.results,
    publishable: result.results.every((each) => each.passed),
    duplicates: result.duplicates,
    card,
    server_time: contractInstant(now.epochMicroseconds),
  });
}

/** The contract's CatalogPublication. */
interface PublicationBody {
  readonly draft_number: number;
  readonly not_duplicate_ids?: string[];
  readonly reason?: string;
}

/** How long a Stage 1 write under the publication's locks waits for another transaction's row. */
const STAGE_ONE_WAIT = "100ms";

/** A Postgres error's SQLSTATE, if it has one. */
function sqlState(error: unknown): string | undefined {
  return error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : undefined;
}

/**
 * A write to Stage 1's tables under the publication's locks, in a savepoint that waits at most
 * `STAGE_ONE_WAIT` for a row another transaction is writing with the same name, key or label, well
 * under Postgres's one-second deadlock check, so the publication never closes a cycle with a
 * transaction that holds such a row and waits for the publication's category (ADR-051 puts variants
 * before entries and categories). False when the write made or changed nothing, met a row made
 * meanwhile, or ran out of time: the publication fails `duplicates`, nothing written.
 */
async function stageOneWrite(tx: Tx, write: (sp: Tx) => Promise<readonly unknown[]>): Promise<boolean> {
  try {
    return await tx.savepoint(async (sp) => {
      const [before] = await sp<{ setting: string }[]>`SELECT pg_catalog.current_setting('lock_timeout') AS setting`;
      if (before === undefined) throw new Error("catalog-publish: no lock_timeout setting");
      await sp`SELECT pg_catalog.set_config('lock_timeout', ${STAGE_ONE_WAIT}, true)`;
      const written = await write(sp);
      await sp`SELECT pg_catalog.set_config('lock_timeout', ${before.setting}, true)`;
      return written.length > 0;
    });
  } catch (error) {
    // 23505: a row made meanwhile (another transaction committed it first); 55P03: still being written.
    if (sqlState(error) === "23505" || sqlState(error) === "55P03") return false;
    throw error;
  }
}

const duplicatesFailed: Outcome = { refusal: "CATALOG_CHECKS_FAILED", facts: { failed_checks: ["duplicates"] } };

/**
 * Publishes the entry's draft as read (publishCatalogEntry; S02; cat §3.2; T64): its receipt; the
 * locks (see the file's head); `If-Match` on the entry's version; no draft, or an archived entry,
 * STATE_CONFLICT; a `draft_number` that isn't the draft's, or a `not_duplicate_ids` id that isn't
 * among the duplicates the checks list, INVALID_REQUEST naming it; the checks again
 * (CATALOG_CHECKS_FAILED naming each that fails). Then Stage 1's row (first publication) or label
 * and search text (a variant's later one with a new title), first, through `stageOneWrite`, so a row
 * another transaction made or is making meanwhile refuses with nothing written; the draft published; the entry's version raised; the audit, with the optional reason; the
 * outbox. Earlier published versions stay (T72).
 */
export async function publishCatalogEntry(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { entry_id: entryId } = request.params as { entry_id: string };
  const body = request.body as PublicationBody;
  const expected = ifMatch(request.headers["if-match"]);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin((tx) => refusalBefore(deps, request, "publishCatalogEntry", entryId, tx));
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerOf(request),
    operationId: "publishCatalogEntry",
    key,
    hash: requestHash(request.method, request.url, body),
    // The key reused on an entry that doesn't exist answers as that entry does (T7).
    mayReplay: (tx: Tx) => refusalBefore(deps, request, "publishCatalogEntry", entryId, tx),
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // The policy before any lock, so a role it refuses holds nothing; again after the locks (T54).
    const first = studioActor(request, "publishCatalogEntry", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    // An entry's kind, family and category never change (db/migrations/0015), so they're read before
    // the locks, to know what to lock.
    const [known] = await tx<{ kind: Kind; family_id: string | null; category_id: string }[]>`
      SELECT kind, family_id, category_id FROM app.catalog_entry WHERE id = ${entryId}
    `;
    if (known !== undefined) {
      if (known.kind === "variant") await lockVariants(tx, [entryId], "update");
      await lockEntryAndFamily(tx, entryId, known.family_id);
      await tx`SELECT 1 FROM app.category WHERE id = ${known.category_id} FOR NO KEY UPDATE`;
    }
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "publishCatalogEntry", now);
    if ("refusal" in actor) return actor;
    if (known === undefined) return { refusal: "NOT_FOUND" };
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    const row = (await entriesById(tx, [entryId])).get(entryId);
    if (row === undefined) throw new Error("catalog-publish: the entry went missing under its lock");
    if (row.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: row.version } };
    if (row.archived_us !== null || row.draft === null) return { refusal: "STATE_CONFLICT" };
    if (body.draft_number !== row.draft.number) return { refusal: "INVALID_REQUEST", facts: { param: "draft_number" } };
    const notDuplicates = new Set(body.not_duplicate_ids ?? []);
    const result = await checked(deps, tx, row, notDuplicates);
    // Only a probable duplicate may be named different: a Stage 1 row in the way refuses whatever is said.
    const listed = new Set(result.probable.map((ref) => ref.id));
    if ([...notDuplicates].some((id) => !listed.has(id))) {
      return { refusal: "INVALID_REQUEST", facts: { param: "not_duplicate_ids" } };
    }
    const failed = failedChecks(result.results);
    if (failed.length > 0) return { refusal: "CATALOG_CHECKS_FAILED", facts: { failed_checks: failed } };

    const at = pgInstant(now.epochMicroseconds);
    const firstPublication = row.published === null;
    const title = result.draft.title;
    if (row.kind === "family" && firstPublication) {
      const made = await stageOneWrite(
        tx,
        (sp) => sp`
          INSERT INTO app.product (id, category_id, name, name_key, created_at)
          VALUES (${entryId}, ${row.category_id}, app.display_cut(${title}, 80),
                  app.fold(app.display_cut(${title}, 80)), ${at})
          ON CONFLICT DO NOTHING
          RETURNING 1
        `,
      );
      if (!made) return duplicatesFailed;
    } else if (row.kind === "variant" && firstPublication) {
      const variant = result.stageOne.variant;
      if (variant === null) throw new Error("catalog-publish: a variant's first publication without its Stage 1 row");
      const { facts } = variant;
      const made = await stageOneWrite(
        tx,
        (sp) => sp`
          INSERT INTO app.variant (id, product_id, label, brand, grade, pack_count, pack_container, size_value,
                                   size_unit, specs, equivalence_key, search_text, status, version, created_at,
                                   updated_at)
          VALUES (${entryId}, ${variant.productId}, ${variant.label}, ${facts.brand ?? null}, ${facts.grade ?? null},
                  ${facts.pack.count}, ${facts.pack.container ?? null},
                  ${facts.pack.size === undefined ? null : String(facts.pack.size.value)}::numeric,
                  ${facts.pack.size?.unit ?? null}, ${sp.json(facts.specs.map((spec) => ({ ...spec })))},
                  ${variant.key}, ${variant.searchText}, 'active', 1, ${at}, ${at})
          ON CONFLICT DO NOTHING
          RETURNING 1
        `,
      );
      if (!made) return duplicatesFailed;
    } else if (row.kind === "variant" && result.stageOne.retitled !== null) {
      // The label and the search text follow a new title; `app.keep_variant` keeps the rest as made.
      const retitled = result.stageOne.retitled;
      const changed = await stageOneWrite(
        tx,
        (sp) => sp`
          UPDATE app.variant SET label = ${title}, search_text = ${retitled}, version = version + 1, updated_at = ${at}
          WHERE id = ${entryId}
          RETURNING 1
        `,
      );
      if (!changed) return duplicatesFailed;
    }
    try {
      await tx`
        UPDATE app.catalog_version SET state = 'published', published_at = ${at}, published_by = ${actor.userId}
        WHERE entry_id = ${entryId} AND state = 'draft'
      `;
    } catch (error) {
      // Its image revoked after the checks read it (ADR-054): the check `image` fails, nothing written.
      if (imageRefused(error)) return { refusal: "CATALOG_CHECKS_FAILED", facts: { failed_checks: ["image"] } };
      throw error;
    }
    const [entry] = await tx<{ version: number }[]>`
      UPDATE app.catalog_entry SET version = version + 1, updated_at = ${at} WHERE id = ${entryId} RETURNING version
    `;
    if (entry === undefined) throw new Error("catalog-publish: the entry went missing under its lock");
    await audit(tx, {
      actorId: actor.userId,
      action: "catalog_entry.publish",
      targetType: "catalog_entry",
      targetId: entryId,
      reason: body.reason ?? null,
      requestId: request.id,
      now,
    });
    await outbox(tx, {
      type: "catalog_entry.published",
      aggregateType: "catalog_entry",
      aggregateId: entryId,
      aggregateVersion: entry.version,
      requestId: request.id,
      now,
      payload: { entry_id: entryId, kind: row.kind, category_id: row.category_id, number: result.draft.number },
    });
    // A new published version can change which registrations fit an open request naming this entry
    // (or its family): a branch it admits now is told in this transaction (T65; slice 3 part 2).
    await dispatchNewlyAdmitted(tx, { entryIds: [entryId], requestId: request.id, now });
    return {
      ok: { status: 201, audience: "studio", schema: "StudioCatalogEntry", value: await readBack(tx, entryId), now },
    };
  });
}

// ---- Archiving.

/** What archiving touches, counted now (the contract's CatalogArchivePreview.affected). */
interface Affected {
  readonly variants: number;
  readonly registrations: number;
  readonly open_requests: number;
  readonly open_offers: number;
  /** Absent from a preview made before they were counted, which reads as stale. */
  readonly reservations?: number;
  readonly units: number;
  /** Absent from a preview made before they were counted, which reads as stale. */
  readonly campaigns?: number;
  /** Absent from a preview made before they were counted, which reads as stale. */
  readonly open_buying_plans?: number;
  /** What rests on it in Le Prix du Jour, for a variant followed there; else absent. */
  readonly daily_pack?: DailyPackUse;
}

/**
 * The counts an archive's preview shows and its application checks again (T8: counts only): a
 * family's published variants not archived; a variant's active registrations, which stop granting
 * demand once it's archived (slice 2c). A family's archive leaves its variants published (FQ78), so
 * their registrations go on granting: none stops. Both are read under the variant's lock, which a
 * registration's batch waits for (ADR-053), so the archive's own count can't move under it. The open
 * requests whose current revision names the entry, at `now` (slice 3; ./open-requests.ts), which keep
 * their snapshot: a request takes no catalog lock (ADR-051), so one published while the archive
 * applies reads as one published just before it. The open offers it ends, those that sell it and those on a
 * request that names it (slice 4; ./open-requests.ts), likewise: an offer takes no catalog lock, so one sent
 * while the archive applies reads as one sent just before it, and keeps its snapshot (T72).
 * The reservations held of it, each still handed over once it's archived (db/migrations/0075), and its units
 * on hand, which nothing but those handovers moves any more (FQ78); a reservation waits for the variant's lock.
 * The Plans d'offre not decided yet that sell it, each of which goes on to its close (T72); a publication waits for the
 * variant's lock too. The open Plans d'achat for it, which nobody joins or answers any more, while the offers already made
 * go on (FQ183): like a request, one published while the archive applies reads as one published just before it.
 * For a variant Le Prix du Jour follows, what rests on it there, which the archive ends (./daily-packs.ts).
 */
async function affectedBy(tx: Tx, row: EntryRow, now: ServerNow): Promise<Affected> {
  const [open] = await tx<{ open_requests: number; open_offers: number; open_buying_plans: number }[]>`
    SELECT (${openRequestsNaming(tx, row.id, now)}) AS open_requests,
           (${openOffersEndedBy(tx, row.id, now)}) AS open_offers,
           (${openPlansNaming(tx, row.id, now)}) AS open_buying_plans`;
  if (open === undefined) throw new Error("catalog-publish: an archive's counts went missing");
  if (row.kind === "family") {
    const [counted] = await tx<{ variants: number }[]>`
      SELECT count(*)::int AS variants FROM app.catalog_entry e
      WHERE e.family_id = ${row.id} AND e.archived_at IS NULL
        AND EXISTS (SELECT 1 FROM app.catalog_version v WHERE v.entry_id = e.id AND v.state = 'published')
    `;
    const variants = counted?.variants ?? 0;
    return { variants, registrations: 0, ...open, reservations: 0, units: 0, campaigns: 0 };
  }
  const [resting] = await tx<{ registrations: number; reservations: number; units: number; campaigns: number }[]>`
    SELECT (SELECT count(*)::int FROM app.branch_product WHERE variant_id = ${row.id} AND state = 'active')
             AS registrations,
           (${heldReservations(tx, row.id, pgInstant(now.epochMicroseconds))}) AS reservations,
           (SELECT COALESCE(sum(on_hand), 0)::int FROM app.branch_stock WHERE variant_id = ${row.id}) AS units,
           (SELECT count(*)::int FROM app.campaign c WHERE c.variant_id = ${row.id}
              AND NOT EXISTS (SELECT 1 FROM app.campaign_end e WHERE e.campaign_id = c.id)) AS campaigns
  `;
  if (resting === undefined) throw new Error("catalog-publish: an archive's counts went missing");
  const followed = await dailyPack(tx, row.id);
  return {
    variants: 0,
    ...open,
    ...resting,
    ...(followed === null ? {} : { daily_pack: await dailyPackUse(tx, row.id, now) }),
  };
}

/** Whether an archive would touch what its preview showed. Its units are left out: sales and receipts move them all day. */
const sameAffected = (a: Affected, b: Affected): boolean =>
  a.variants === b.variants &&
  a.registrations === b.registrations &&
  a.open_requests === b.open_requests &&
  a.open_offers === b.open_offers &&
  a.open_buying_plans === b.open_buying_plans &&
  a.reservations === b.reservations &&
  a.campaigns === b.campaigns &&
  a.daily_pack?.registrations === b.daily_pack?.registrations;

/**
 * Previews archiving a published entry (previewCatalogArchive; S02 / Archivage; cat §2.3): its
 * counts, kept for the operator for PREVIEW_MINUTES with the entry's version. No entry, NOT_FOUND
 * naming `entry_id`; one never published (its draft is discarded instead) or archived already,
 * STATE_CONFLICT.
 */
export async function previewCatalogArchive(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { entry_id: string };
  return runCommand(deps, reply, undefined, async (tx): Promise<Outcome> => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "previewCatalogArchive", now);
    if ("refusal" in actor) return actor;
    const row = (await entriesById(tx, [body.entry_id])).get(body.entry_id);
    if (row === undefined) return { refusal: "NOT_FOUND", facts: { param: "entry_id" } };
    if (row.archived_us !== null || row.published === null) return { refusal: "STATE_CONFLICT" };
    const affected = await affectedBy(tx, row, now);
    const id = newId("cap");
    const expires = later(now, PREVIEW_MINUTES * 60_000);
    await tx`
      INSERT INTO app.catalog_archive_preview (id, operator_id, entry_id, entry_version, affected, created_at, expires_at)
      VALUES (${id}, ${actor.userId}, ${row.id}, ${row.version}, ${tx.json({ ...affected })},
              ${pgInstant(now.epochMicroseconds)}, ${pgInstant(expires)})
    `;
    return {
      ok: {
        status: 200,
        audience: "studio",
        schema: "CatalogArchivePreview",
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

interface ArchivePreviewRow {
  readonly operator_id: string;
  readonly entry_id: string;
  readonly entry_version: number;
  readonly affected: Affected;
  readonly expires_us: string;
}

/**
 * Archives an entry from the operator's own preview (archiveCatalogEntry; S02; cat §2.3, §11.1;
 * CAT-10; T72): a preview that's missing or another operator's is NOT_FOUND naming `preview_id`;
 * expired, or an entry whose version or counts moved since, PREVIEW_STALE. Then the archive's row
 * (once per entry, once per preview), the entry archived and its draft discarded, a variant's Stage 1
 * row archived, the audit with the reason, the outbox. A family's variants stay published (the
 * contract's `affected.variants`); every snapshot that names the entry keeps it.
 */
export async function archiveCatalogEntry(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { preview_id: string; reason: string };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerOf(request),
    operationId: "archiveCatalogEntry",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: Tx) => {
      const actor = studioActor(request, "archiveCatalogEntry", await deps.clock.sample(tx));
      return "refusal" in actor ? actor : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // The policy before any lock, so a role it refuses holds nothing; again after the locks (T54).
    const first = studioActor(request, "archiveCatalogEntry", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    // A preview never changes (db/migrations/0015), so it's read before the locks, to know what to lock.
    const [preview] = await tx<ArchivePreviewRow[]>`
      SELECT operator_id, entry_id, entry_version, affected,
             (EXTRACT(EPOCH FROM expires_at) * 1000000)::int8::text AS expires_us
      FROM app.catalog_archive_preview WHERE id = ${body.preview_id}
    `;
    let followed: DailyPack | null = null;
    if (preview !== undefined) {
      // A variant's Stage 1 row, then the entry with a variant's family (ADR-051), so a family's archive
      // counts its variants while none of them is being archived; a family has no Stage 1 variant.
      const [known] = await tx<{ family_id: string | null }[]>`
        SELECT family_id FROM app.catalog_entry WHERE id = ${preview.entry_id}
      `;
      await lockVariants(tx, [preview.entry_id], "update");
      // Then its row in Le Prix du Jour, if it's followed there, which the archive ends (ADR-071).
      followed = await dailyPack(tx, preview.entry_id, "update");
      await lockEntryAndFamily(tx, preview.entry_id, known?.family_id ?? null);
    }
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "archiveCatalogEntry", now);
    if ("refusal" in actor) return actor;
    if (preview === undefined || preview.operator_id !== actor.userId) {
      return { refusal: "NOT_FOUND", facts: { param: "preview_id" } };
    }
    const row = (await entriesById(tx, [preview.entry_id])).get(preview.entry_id);
    if (row === undefined) throw new Error("catalog-publish: a preview's entry is gone");
    const expired = now.epochMicroseconds >= (fromMicros(preview.expires_us) ?? 0n);
    if (expired || row.version !== preview.entry_version || row.archived_us !== null || row.published === null) {
      return { refusal: "PREVIEW_STALE" };
    }
    if (!sameAffected(await affectedBy(tx, row, now), preview.affected)) return { refusal: "PREVIEW_STALE" };

    const archiveId = newId("car");
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      INSERT INTO app.catalog_archive (id, preview_id, entry_id, reason, operator_id, archived_at)
      VALUES (${archiveId}, ${body.preview_id}, ${row.id}, ${body.reason}, ${actor.userId}, ${at})
    `;
    // The entry's row first, then its draft, the order a save and a merge take them in (ADR-051).
    const [entry] = await tx<{ version: number }[]>`
      UPDATE app.catalog_entry SET archived_at = ${at}, version = version + 1, updated_at = ${at}
      WHERE id = ${row.id}
      RETURNING version
    `;
    if (entry === undefined) throw new Error("catalog-publish: the entry went missing under its lock");
    await tx`UPDATE app.catalog_version SET state = 'discarded' WHERE entry_id = ${row.id} AND state = 'draft'`;
    if (row.kind === "variant") {
      // No new stock, price or merge into it (Stage 1 reads active variants); its units stay counted.
      await tx`
        UPDATE app.variant SET status = 'archived', version = version + 1, updated_at = ${at}
        WHERE id = ${row.id} AND status = 'active'
      `;
      if (followed !== null) {
        await endDailyPack(tx, {
          variantId: row.id,
          change: "archived",
          reason: body.reason,
          operatorId: actor.userId,
          requestId: request.id,
          now,
        });
      }
    }
    await audit(tx, {
      actorId: actor.userId,
      action: "catalog_entry.archive",
      targetType: "catalog_entry",
      targetId: row.id,
      reason: body.reason,
      requestId: request.id,
      now,
    });
    await outbox(tx, {
      type: "catalog_entry.archived",
      aggregateType: "catalog_entry",
      aggregateId: row.id,
      aggregateVersion: entry.version,
      requestId: request.id,
      now,
      payload: { entry_id: row.id, kind: row.kind, category_id: row.category_id },
    });
    const [name] = await tx<{ display_name: string | null }[]>`
      SELECT display_name FROM app.app_user WHERE id = ${actor.userId}
    `;
    return {
      ok: {
        status: 201,
        audience: "studio",
        schema: "CatalogArchive",
        value: {
          id: archiveId,
          entry: { id: row.id, kind: row.kind, title: row.published.title },
          reason: body.reason,
          by: operator(actor.userId, name?.display_name ?? null),
          archived_at: contractInstant(now.epochMicroseconds),
        },
        now,
      },
    };
  });
}
