// Catalog entries, families and variants, in versions (the contract's listStudioCatalog,
// getStudioCatalogEntry, createCatalogFamily, createCatalogVariant, saveCatalogVersion,
// discardCatalogDraft and getCatalogEntry; cat §2, §3.2, §8.2, §11; spec §19, §26; S02; ADR-044; T1,
// T6, T7, T9, T54, T64; docs/plans/stage-2-catalog.md part 2).
//
// Studio's admin creates a family or a variant as a draft, saves its next version, and discards a
// draft; publishing and archiving are ./catalog-publish.ts's (part 3), from the helpers exported here. An entry's versions are kept
// (db/migrations/0015_catalog_entries.sql): a draft changes only by being saved again, a published
// version never. Each change is a command (./command.ts): a creation under an `Idempotency-Key`
// (nothing is locked but a variant's family, shared, so it isn't discarded while the variant is made;
// a never-published family with live variants can't be discarded after); a save under
// `If-Match` on the entry's version, and a discard under both; the entry's row locked, with the
// policy before the lock and again after it with the clock (T1, T6); then the write with its audit
// event. The rules on what a version holds are ./catalog-entry-rules.ts's. The public read gives an
// entry's latest published version, published or archived, and never a draft (T7).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Attribute } from "./category-schema.ts";
import {
  attributesFit,
  identified,
  kindProblem,
  materialChange,
  requiredKeysFit,
  valueDisplay,
  type Condition,
  type Content,
  type PackFacts,
  type ValueInput,
} from "./catalog-entry-rules.ts";
import {
  catalogImageOf,
  imageRefused,
  imagesAllowed,
  mainImage,
  readyImages,
  shownImagesSql,
  type NamedImage,
  type ShownImage,
} from "./catalog-images.ts";
import { fold } from "./catalog-text.ts";
import { packGaps, type PackGap } from "./daily-pack-rules.ts";
import { audit, idempotencyKey, ifMatch, requestHash, runCommand, type Outcome, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { send } from "./respond.ts";
import type { StorageAdapter } from "./storage/supabase.ts";
import { studioActor } from "./studio-verification.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

type Sql = postgres.Sql | postgres.TransactionSql;
export type Kind = "family" | "variant";
type Unit = "g" | "kg" | "ml" | "l";

/** A version's columns as one JSON object (`versionJson`), with its schema version's attributes. */
export interface VersionJson {
  readonly number: number;
  readonly ready_for_review: boolean;
  readonly schema_version: number;
  readonly title: string;
  readonly brand: string | null;
  readonly model: string | null;
  readonly grade: string | null;
  readonly gtin: string | null;
  readonly generic: boolean | null;
  readonly pack_count: number | null;
  readonly pack_container: string | null;
  readonly size_value: number | null;
  readonly size_unit: Unit | null;
  readonly attributes: ValueInput[];
  readonly required_attribute_keys: string[] | null;
  readonly conditions: Condition[] | null;
  readonly aliases: string[];
  readonly image_id: string | null;
  readonly image_kind: "exact" | "representative" | null;
  /** The images it names after its main one, in order (ADR-084). */
  readonly more_image_ids: string[];
  readonly placeholder: boolean;
  readonly saved_us: string;
  readonly saved_by: string | null;
  readonly saved_name: string | null;
  readonly published_us: string | null;
  readonly published_by: string | null;
  readonly published_name: string | null;
  readonly schema: Attribute[];
  /**
   * The images it shows now, in order (./catalog-images.ts `shownImagesSql`): each one it names, or its
   * revocation's replacement. What a buyer reads of them is `mainImage` or `readyImages`.
   */
  readonly shown_images: ShownImage[];
}

export interface EntryRow {
  readonly id: string;
  readonly kind: Kind;
  readonly category_id: string;
  readonly family_id: string | null;
  readonly family_title: string | null;
  readonly version: number;
  readonly created_us: string;
  readonly updated_us: string;
  readonly archived_us: string | null;
  readonly published: VersionJson | null;
  readonly draft: VersionJson | null;
  readonly equivalence_key: string | null;
  readonly merged_id: string | null;
  readonly merged_title: string | null;
  /** The branches' active registrations of it, or of a family's variants. */
  readonly registrations: number;
  /** Whether retrieval finds its published version by meaning (`indexStatusSql`); null with none. */
  readonly index_status: "current" | "pending" | "failed" | "suspended" | null;
  /** Since when Le Prix du Jour follows it, null when it doesn't (./daily-packs.ts). */
  readonly followed_us: string | null;
  /** With `followed_us`: whether a shop's first price started it, not Studio (ADR-090). */
  readonly followed_by_shop: boolean | null;
  /** When Studio stopped it, while that's the last thing said of it. */
  readonly stopped_us: string | null;
  /** The attributes its category's latest published schema requires, in its order. */
  readonly required_keys: string[];
}

/**
 * Whether retrieval by meaning finds entry `e`'s current published version (the contract's StudioIndexStatus;
 * ADR-048; db/migrations/0040): `current` once the serving model has its text's vector; else its job's state
 * for the model that indexes (the serving model's, or while a reindex runs the reindex's, whose vectors the
 * serving model takes over at its end): pending or running `pending`, `failed`, `suspended`, and done for a
 * reindex not yet ended, or no job yet (the upkeep queues one), `pending`. Null with no published version or
 * once archived: no `catalog_search` row.
 */
const indexStatusSql = (sql: Sql) => sql`
  (SELECT CASE
            WHEN EXISTS (SELECT 1 FROM app.catalog_embedding x
                         WHERE x.entry_id = s.entry_id AND x.model = r.serving_model
                           AND x.text_sha256 = s.text_sha256) THEN 'current'
            ELSE COALESCE((SELECT CASE j.state WHEN 'failed' THEN 'failed' WHEN 'suspended' THEN 'suspended'
                                               ELSE 'pending' END
                           FROM app.catalog_index_job j
                           WHERE j.entry_id = s.entry_id AND j.number = s.number AND j.state <> 'stale'
                             AND j.model = CASE WHEN r.reindex_model IS NOT NULL AND r.finished_at IS NULL
                                                THEN r.reindex_model ELSE r.serving_model END),
                          'pending')
          END
   FROM app.catalog_search s CROSS JOIN app.catalog_reindex r
   WHERE s.entry_id = e.id AND r.id = 'catalog')`;

/** A version's columns (`v`, its schema version `s`, its operators now `su`, `pu`) as one JSON object. */
const versionJson = (sql: Sql) => sql`
  pg_catalog.jsonb_build_object(
    'number', v.number, 'ready_for_review', v.ready_for_review, 'schema_version', v.schema_version,
    'title', v.title, 'brand', v.brand, 'model', v.model, 'grade', v.grade, 'gtin', v.gtin, 'generic', v.generic,
    'pack_count', v.pack_count, 'pack_container', v.pack_container, 'size_value', v.size_value,
    'size_unit', v.size_unit, 'attributes', v.attributes,
    'required_attribute_keys', pg_catalog.to_jsonb(v.required_attribute_keys),
    'conditions', pg_catalog.to_jsonb(v.conditions), 'aliases', pg_catalog.to_jsonb(v.aliases),
    'image_id', v.image_id, 'image_kind', v.image_kind,
    'more_image_ids', pg_catalog.to_jsonb(v.more_image_ids), 'placeholder', v.placeholder,
    'saved_us', (EXTRACT(EPOCH FROM v.saved_at) * 1000000)::int8::text,
    'saved_by', v.saved_by, 'saved_name', su.display_name,
    'published_us', (EXTRACT(EPOCH FROM v.published_at) * 1000000)::int8::text,
    'published_by', v.published_by, 'published_name', pu.display_name,
    'schema', s.attributes, 'shown_images', ${shownImagesSql(sql)})`;

/** One version of entry `entry` (a column) as `versionJson`: its draft, or its latest published one. */
export const versionOf = (sql: Sql, entry: postgres.PendingQuery<postgres.Row[]>, state: "draft" | "published") => sql`
  SELECT ${versionJson(sql)} AS version
  FROM app.catalog_version v
  JOIN app.category_schema s ON s.category_id = v.category_id AND s.number = v.schema_version
  LEFT JOIN app.app_user su ON su.id = v.saved_by
  LEFT JOIN app.app_user pu ON pu.id = v.published_by
  WHERE v.entry_id = ${entry} AND v.state = ${state}
  ORDER BY v.number DESC LIMIT 1`;

/**
 * Version `number` of entry `entry` (columns or values) as `versionJson`, whatever its state: a request's
 * revision names a published one, which never changes once published (T64, T72).
 */
export const versionNumbered = (
  sql: Sql,
  entry: postgres.PendingQuery<postgres.Row[]>,
  number: postgres.PendingQuery<postgres.Row[]>,
) => sql`
  SELECT ${versionJson(sql)} AS version
  FROM app.catalog_version v
  JOIN app.category_schema s ON s.category_id = v.category_id AND s.number = v.schema_version
  LEFT JOIN app.app_user su ON su.id = v.saved_by
  LEFT JOIN app.app_user pu ON pu.id = v.published_by
  WHERE v.entry_id = ${entry} AND v.number = ${number}`;

/**
 * What a merged variant (a column or a value) reads as now, by its published title: the end of its chain of merges, since
 * the one it joined may have been merged too (0011). No row for one that wasn't merged.
 */
export const mergedInto = (sql: Sql, variant: postgres.PendingQuery<postgres.Row[]>) => sql`
  WITH RECURSIVE became (id, hops) AS (
    SELECT v.merged_into, 1 FROM app.variant v WHERE v.id = ${variant} AND v.merged_into IS NOT NULL
    UNION ALL
    SELECT v.merged_into, b.hops + 1 FROM became b JOIN app.variant v ON v.id = b.id
    WHERE v.merged_into IS NOT NULL AND b.hops < 32
  )
  SELECT b.id AS merged_id,
         (SELECT t.title FROM app.catalog_version t WHERE t.entry_id = b.id AND t.state = 'published'
          ORDER BY t.number DESC LIMIT 1) AS merged_title
  FROM became b ORDER BY b.hops DESC LIMIT 1`;

/** What says whether entry `e` is or can be followed in Le Prix du Jour, beside its published version and its archive. */
const followFacts = (sql: Sql) => sql`
           (SELECT (EXTRACT(EPOCH FROM d.followed_since) * 1000000)::int8::text
            FROM app.daily_pack d WHERE d.variant_id = e.id) AS followed_us,
           (SELECT CASE WHEN c.change = 'stopped' THEN (EXTRACT(EPOCH FROM c.changed_at) * 1000000)::int8::text END
            FROM app.daily_pack_change c WHERE c.variant_id = e.id ORDER BY c.number DESC LIMIT 1) AS stopped_us,
           ARRAY(SELECT a.item ->> 'key'
                 FROM (SELECT cs.attributes FROM app.category_schema cs
                       WHERE cs.category_id = e.category_id AND cs.state = 'published'
                       ORDER BY cs.number DESC LIMIT 1) AS latest,
                      pg_catalog.jsonb_array_elements(latest.attributes) WITH ORDINALITY AS a (item, at)
                 WHERE (a.item ->> 'required')::boolean
                 ORDER BY a.at) AS required_keys`;

/** The part of an entry's row that Le Prix du Jour judges it on (./daily-packs.ts). */
export type PackRow = Pick<
  EntryRow,
  "id" | "kind" | "archived_us" | "published" | "followed_us" | "stopped_us" | "required_keys"
>;

/** That part alone, of the entries of `ids` that exist: a shop's own list asks for a page of them at once. */
export async function packRows(sql: Sql, ids: readonly string[]): Promise<PackRow[]> {
  return sql<PackRow[]>`
    SELECT e.id, e.kind, (EXTRACT(EPOCH FROM e.archived_at) * 1000000)::int8::text AS archived_us,
           published.version AS published, ${followFacts(sql)}
    FROM app.catalog_entry e
    LEFT JOIN LATERAL (${versionOf(sql, sql`e.id`, "published")}) published ON true
    WHERE e.id = ANY(${[...ids]}::text[])
  `;
}

/**
 * The entries as Studio reads them, by id, one statement so an entry's version and its versions come
 * from one snapshot. A variant's family by its current title (its draft's, else its published
 * version's); its comparison key and the variant Stage 1 merged it into once Stage 1's row exists;
 * the branches' active registrations of it, or of a family's variants (cat §5.1; slice 2c).
 */
export async function entriesById(sql: Sql, ids: readonly string[]): Promise<Map<string, EntryRow>> {
  const rows = await sql<EntryRow[]>`
    SELECT e.id, e.kind, e.category_id, e.family_id, e.version,
           (EXTRACT(EPOCH FROM e.created_at) * 1000000)::int8::text AS created_us,
           (EXTRACT(EPOCH FROM e.updated_at) * 1000000)::int8::text AS updated_us,
           (EXTRACT(EPOCH FROM e.archived_at) * 1000000)::int8::text AS archived_us,
           published.version AS published, draft.version AS draft,
           (SELECT f.title FROM app.catalog_version f WHERE f.entry_id = e.family_id AND f.state <> 'discarded'
            ORDER BY f.state = 'draft' DESC, f.number DESC LIMIT 1) AS family_title,
           sv.equivalence_key, sv.merged_into AS merged_id,
           COALESCE((SELECT t.title FROM app.catalog_version t WHERE t.entry_id = sv.merged_into AND t.state = 'published'
                     ORDER BY t.number DESC LIMIT 1), mv.label) AS merged_title,
           (SELECT count(*)::int FROM app.branch_product p
            WHERE p.state = 'active'
              AND (p.variant_id = e.id
                   OR p.variant_id IN (SELECT c.id FROM app.catalog_entry c WHERE c.family_id = e.id))) AS registrations,
           ${indexStatusSql(sql)} AS index_status,
           (SELECT c.branch_id IS NOT NULL FROM app.daily_pack d JOIN app.daily_pack_change c ON c.id = d.change_id
            WHERE d.variant_id = e.id) AS followed_by_shop,
           ${followFacts(sql)}
    FROM app.catalog_entry e
    LEFT JOIN LATERAL (${versionOf(sql, sql`e.id`, "published")}) published ON true
    LEFT JOIN LATERAL (${versionOf(sql, sql`e.id`, "draft")}) draft ON true
    LEFT JOIN app.variant sv ON sv.id = e.id AND e.kind = 'variant'
    LEFT JOIN app.variant mv ON mv.id = sv.merged_into
    WHERE e.id = ANY(${[...ids]}::text[])
  `;
  return new Map(rows.map((row) => [row.id, row]));
}

const instant = (us: string | null): string => contractInstant(fromMicros(us) ?? 0n);

export const operator = (userId: string, name: string | null) => ({
  user_id: userId,
  ...(name === null ? {} : { display_name: name }),
});

function packOf(version: VersionJson): PackFacts | undefined {
  if (version.pack_count === null) return undefined;
  return {
    count: version.pack_count,
    ...(version.pack_container === null ? {} : { container: version.pack_container }),
    ...(version.size_value === null || version.size_unit === null
      ? {}
      : { size: { value: version.size_value, unit: version.size_unit } }),
  };
}

/** What a version says, its photographs apart. */
function saidOf(version: VersionJson): Omit<Content, "image" | "more_image_ids" | "placeholder"> {
  const pack = packOf(version);
  return {
    title: version.title,
    ...(version.brand === null ? {} : { brand: version.brand }),
    ...(version.model === null ? {} : { model: version.model }),
    ...(version.grade === null ? {} : { grade: version.grade }),
    ...(version.gtin === null ? {} : { gtin: version.gtin }),
    ...(version.generic === null ? {} : { generic: version.generic }),
    ...(pack === undefined ? {} : { pack }),
    attributes: version.attributes,
    ...(version.required_attribute_keys === null ? {} : { required_attribute_keys: version.required_attribute_keys }),
    ...(version.conditions === null ? {} : { conditions: version.conditions }),
    aliases: version.aliases,
    ready_for_review: version.ready_for_review,
  };
}

/** A version's content, as the rules read it. */
export function contentOf(version: VersionJson): Content {
  return {
    ...saidOf(version),
    ...(version.image_id === null || version.image_kind === null
      ? {}
      : { image: { id: version.image_id, kind: version.image_kind }, more_image_ids: version.more_image_ids }),
    placeholder: version.placeholder,
  };
}

/** The values a version states, in its schema version's order, as the contract's AttributeValue. */
export function valuesOf(values: readonly ValueInput[], schema: readonly Attribute[]): Record<string, unknown>[] {
  const order = new Map(schema.map((attribute, at) => [attribute.key, at]));
  return [...values]
    .sort((a, b) => (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0))
    .map((value) => {
      const attribute = schema.find((each) => each.key === value.key);
      if (attribute === undefined) throw new Error("catalog-entries: a value outside its schema version");
      return {
        type: value.type,
        key: value.key,
        label: attribute.label,
        display: valueDisplay(attribute, value),
        on_card: attribute.on_card,
        value: value.value,
      };
    });
}

/** The contract's Pack. */
export function packJson(pack: PackFacts): Record<string, unknown> {
  return {
    count: pack.count,
    ...(pack.container === undefined ? {} : { container: pack.container }),
    ...(pack.size === undefined ? {} : { size: { value: pack.size.value, unit: pack.size.unit } }),
  };
}

/** The contract's StudioCatalogVersion. */
function studioVersionOf(version: VersionJson): Record<string, unknown> {
  const content = contentOf(version);
  return {
    number: version.number,
    title: content.title,
    ...(content.brand === undefined ? {} : { brand: content.brand }),
    ...(content.model === undefined ? {} : { model: content.model }),
    ...(content.grade === undefined ? {} : { grade: content.grade }),
    ...(content.gtin === undefined ? {} : { gtin: content.gtin }),
    ...(content.pack === undefined ? {} : { pack: packJson(content.pack) }),
    ...(content.generic === undefined ? {} : { generic: content.generic }),
    attributes: valuesOf(content.attributes, version.schema),
    ...(content.required_attribute_keys === undefined
      ? {}
      : { required_attribute_keys: content.required_attribute_keys }),
    ...(content.conditions === undefined ? {} : { conditions: content.conditions }),
    aliases: content.aliases,
    ...(content.image === undefined ? {} : { image: content.image }),
    // What it shows now, so Studio edits the list a buyer sees, not one naming a withdrawn image (ADR-084).
    ...(version.shown_images.length === 0
      ? {}
      : { images: version.shown_images.map((image) => ({ id: image.id, kind: image.kind })) }),
    ...(content.placeholder ? { placeholder: true } : {}),
    schema_version: version.schema_version,
    ready_for_review: version.ready_for_review,
    saved_at: instant(version.saved_us),
    ...(version.saved_by === null ? {} : { saved_by: operator(version.saved_by, version.saved_name) }),
    ...(version.published_us === null ? {} : { published_at: instant(version.published_us) }),
    ...(version.published_by === null ? {} : { published_by: operator(version.published_by, version.published_name) }),
  };
}

/** An entry's state (the contract's CatalogState). */
function stateOf(row: EntryRow): "draft" | "review" | "published" | "archived" {
  if (row.archived_us !== null) return "archived";
  if (row.published !== null) return "published";
  return row.draft?.ready_for_review === true ? "review" : "draft";
}

/** What a variant lacks to be followed in Le Prix du Jour (./daily-pack-rules.ts), judged as published. */
export const entryGaps = (row: Pick<PackRow, "archived_us" | "published" | "required_keys">): PackGap[] =>
  packGaps({
    published: row.published === null ? null : contentOf(row.published),
    archived: row.archived_us !== null,
    required: row.required_keys,
  });

/** The contract's StudioDailyPack; one followed has nothing to show as missing, whatever its category requires since. */
const dailyPackOf = (row: EntryRow): Record<string, unknown> =>
  row.followed_us === null
    ? {
        followed: false,
        ...(row.stopped_us === null || row.archived_us !== null ? {} : { stopped_at: instant(row.stopped_us) }),
        gaps: entryGaps(row),
      }
    : {
        followed: true,
        followed_since: instant(row.followed_us),
        followed_by: row.followed_by_shop === true ? "shop" : "studio",
        gaps: [],
      };

/** The contract's StudioCatalogEntry. Registrations come with slice 2c. */
function studioEntryOf(row: EntryRow): Record<string, unknown> {
  return {
    id: row.id,
    kind: row.kind,
    state: stateOf(row),
    category_id: row.category_id,
    ...(row.family_id === null || row.family_title === null
      ? {}
      : { family: { id: row.family_id, title: row.family_title } }),
    ...(row.published === null ? {} : { published: studioVersionOf(row.published) }),
    ...(row.draft === null ? {} : { draft: studioVersionOf(row.draft) }),
    ...(row.merged_id === null || row.merged_title === null
      ? {}
      : { merged_into: { id: row.merged_id, label: row.merged_title } }),
    ...(row.equivalence_key === null ? {} : { equivalence_key: row.equivalence_key }),
    registrations: row.registrations,
    version: row.version,
    created_at: instant(row.created_us),
    updated_at: instant(row.updated_us),
    ...(row.archived_us === null ? {} : { archived_at: instant(row.archived_us) }),
    ...(row.index_status === null ? {} : { index_status: row.index_status }),
    ...(row.kind === "variant" ? { daily_pack: dailyPackOf(row) } : {}),
  };
}

/** The entry as Studio reads it, after a change in the same transaction. */
export async function readBack(tx: postgres.TransactionSql, entryId: string): Promise<Record<string, unknown>> {
  const row = (await entriesById(tx, [entryId])).get(entryId);
  if (row === undefined) throw new Error("catalog-entries: the entry went missing under its lock");
  return studioEntryOf(row);
}

/** A receipt's caller: the Studio session's account (the route's onRequest let only one through). */
export function callerOf(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "studio" ? actor.userId : "";
}

// ---- Reads.

interface ListQuery {
  readonly q?: string;
  readonly kind?: Kind;
  readonly state?: "draft" | "review" | "published" | "archived";
  readonly category_id?: string;
  readonly family_id?: string;
  readonly followed?: boolean;
  readonly cursor?: string;
  readonly limit?: number;
}

/** An entry's current title (its draft's, else its latest published version's, else its last version's). */
const currentTitle = (sql: Sql) => sql`
  (SELECT v.title FROM app.catalog_version v WHERE v.entry_id = e.id
   ORDER BY v.state = 'draft' DESC, v.state = 'published' DESC, v.number DESC LIMIT 1)`;

/**
 * `text` folded, each size in it one word, however it's written: « 0,5 L », « 0.5l » are "0d5l", « 1 000 g » is
 * "1000g". So a number is never read apart from its unit: « 25 g » isn't in "25kg 25000g". The query and the
 * catalog go through it alike.
 */
const foldedSizes = (sql: Sql, text: postgres.PendingQuery<postgres.Row[]>) => {
  const space = "[ \\u00a0\\u202f]";
  const unit = `${space}?(kg|g|ml|l)(?![a-z0-9])`;
  return sql`app.fold(
    pg_catalog.regexp_replace(pg_catalog.regexp_replace(pg_catalog.regexp_replace(${text},
      ${`(?<![a-z0-9.,])([0-9]{1,3})${space}(?=[0-9]{3}${unit})`}, '\\1', 'gi'),
      ${`([0-9])[.,](?=[0-9]+${unit})`}, '\\1d', 'gi'),
      ${`([0-9])${space}(?=${unit})`}, '\\1', 'gi'))`;
};

/**
 * What Studio's search reads of a version `v`: its title, brand, model, grade, barcode and aliases; its pack
 * as Studio writes it (« sac de 25 kg », « lot de 6 »), its size in its other unit too; and each
 * characteristic by its name and its value in the version's own schema, a number as the card groups it and
 * as typed ("Batterie 10000 mAh 10000mAh 10 000"), a yes or no by its name alone, and only when it's yes.
 */
const searchedText = (sql: Sql) => sql`
  pg_catalog.concat_ws(' ',
    v.title, v.brand, v.model, v.grade, v.gtin, pg_catalog.array_to_string(v.aliases, ' '), v.pack_container,
    CASE WHEN v.pack_count > 1 THEN 'lot de ' || v.pack_count || ' x' WHEN v.pack_container IS NOT NULL THEN 'de' END,
    pg_catalog.trim_scale(v.size_value) || v.size_unit,
    CASE v.size_unit WHEN 'kg' THEN pg_catalog.trim_scale(v.size_value * 1000) || 'g'
                     WHEN 'g' THEN pg_catalog.trim_scale(v.size_value / 1000) || 'kg'
                     WHEN 'l' THEN pg_catalog.trim_scale(v.size_value * 1000) || 'ml'
                     WHEN 'ml' THEN pg_catalog.trim_scale(v.size_value / 1000) || 'l' END,
    (SELECT pg_catalog.string_agg(pg_catalog.concat_ws(' ', asked.item ->> 'label',
              (SELECT choice.item ->> 'label'
               FROM pg_catalog.jsonb_array_elements(asked.item -> 'choices') AS choice (item)
               WHERE choice.item -> 'value' = stated.item -> 'value'),
              number.amount, asked.item ->> 'unit', number.amount || (asked.item ->> 'unit'),
              CASE WHEN number.amount >= 1000
                   THEN pg_catalog.regexp_replace(pg_catalog.trunc(number.amount)::text,
                                                  '([0-9])(?=([0-9]{3})+$)', '\\1 ', 'g') END), ' ')
     FROM app.category_schema s
     CROSS JOIN pg_catalog.jsonb_array_elements(s.attributes) AS asked (item)
     JOIN pg_catalog.jsonb_array_elements(v.attributes) AS stated (item)
       ON stated.item -> 'key' = asked.item -> 'key'
     CROSS JOIN LATERAL (
       SELECT CASE WHEN asked.item ->> 'type' = 'number'
                   THEN pg_catalog.trim_scale((stated.item ->> 'value')::numeric) END AS amount) AS number
     WHERE s.category_id = v.category_id AND s.number = v.schema_version
       AND NOT (asked.item ->> 'type' = 'boolean' AND stated.item ->> 'value' = 'false')))`;

/**
 * Studio's catalog (listStudioCatalog; S02 / Catalogue): every entry, drafts and archived ones
 * included, by current title in French order, then id. `q`'s words each start a word of what the entry's
 * draft or its latest published version says (`searchedText`), a number only as a whole one ("4" doesn't
 * find "43") and a size only as that size (`foldedSizes`); a `q` of nothing but punctuation finds nothing.
 * `category_id` takes the categories under it, three deep at most; `followed` keeps the variants Le Prix du
 * Jour follows, or those it doesn't. The cursor is the last entry's id:
 * its place is computed again, whatever happened to it since.
 */
export async function listStudioCatalog(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as ListQuery;
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const actor = studioActor(request, "listStudioCatalog", await deps.clock.sample(tx));
    if ("refusal" in actor) return actor;
    const [asked] = await tx<{ words: string[] }[]>`
      SELECT pg_catalog.string_to_array(${foldedSizes(tx, tx`${query.q ?? ""}::text`)}, ' ') AS words
    `;
    const words = asked?.words ?? [];
    if (query.q !== undefined && words.length === 0)
      return { shown: [], entries: new Map<string, EntryRow>(), more: false };
    let after: { title: string; id: string } | null = null;
    if (query.cursor !== undefined) {
      if (!ID.test(query.cursor)) return { invalid: "cursor" };
      const [from] = await tx<{ title: string }[]>`
        SELECT ${currentTitle(tx)} AS title FROM app.catalog_entry e WHERE e.id = ${query.cursor}
      `;
      if (!from) return { invalid: "cursor" };
      after = { title: from.title, id: query.cursor };
    }
    const category = query.category_id ?? null;
    const rows = await tx<{ id: string }[]>`
      SELECT q.id FROM (
        SELECT e.id, ${currentTitle(tx)} AS title,
               CASE WHEN e.archived_at IS NOT NULL THEN 'archived'
                    WHEN EXISTS (SELECT 1 FROM app.catalog_version v WHERE v.entry_id = e.id AND v.state = 'published')
                      THEN 'published'
                    WHEN EXISTS (SELECT 1 FROM app.catalog_version v
                                 WHERE v.entry_id = e.id AND v.state = 'draft' AND v.ready_for_review) THEN 'review'
                    ELSE 'draft' END AS state
        FROM app.catalog_entry e
        WHERE (${query.kind ?? null}::text IS NULL OR e.kind = ${query.kind ?? null})
          AND (${query.family_id ?? null}::text IS NULL OR e.family_id = ${query.family_id ?? null})
          AND (${query.followed ?? null}::boolean IS NULL
               OR (e.kind = 'variant'
                   AND EXISTS (SELECT 1 FROM app.daily_pack d WHERE d.variant_id = e.id) = ${query.followed ?? null}))
          AND (${category}::text IS NULL OR e.category_id IN (
                 SELECT c.id FROM app.category c LEFT JOIN app.category up ON up.id = c.parent_id
                 WHERE ${category} IN (c.id, c.parent_id, up.parent_id)))
          AND (${words.length === 0} OR NOT EXISTS (
                WITH said AS MATERIALIZED (
                  SELECT ${foldedSizes(tx, searchedText(tx))} AS text FROM app.catalog_version v
                  WHERE v.entry_id = e.id
                    AND (v.state = 'draft'
                         OR v.number = (SELECT max(p.number) FROM app.catalog_version p
                                        WHERE p.entry_id = e.id AND p.state = 'published')))
                SELECT 1 FROM pg_catalog.unnest(${words}::text[]) AS w (word)
                WHERE NOT EXISTS (SELECT 1 FROM said WHERE app.starts_a_word(said.text, w.word))))
      ) q
      WHERE (${query.state ?? null}::text IS NULL OR q.state = ${query.state ?? null})
        AND (${after === null} OR (q.title COLLATE app.fr, q.id)
                                  > (${after?.title ?? ""}::text COLLATE app.fr, ${after?.id ?? ""}::text))
      ORDER BY q.title COLLATE app.fr, q.id
      LIMIT ${limit + 1}
    `;
    const shown = rows.slice(0, limit);
    return {
      shown,
      entries: await entriesById(
        tx,
        shown.map((row) => row.id),
      ),
      more: rows.length > limit,
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  const items = answer.shown.flatMap((row) => {
    const entry = answer.entries.get(row.id);
    return entry === undefined ? [] : [studioEntryOf(entry)];
  });
  const last = answer.more ? answer.shown.at(-1) : undefined;
  return send(reply, 200, "studio", "StudioCatalogPage", {
    items,
    ...(last === undefined ? {} : { next_cursor: last.id }),
  });
}

export async function getStudioCatalogEntry(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { entry_id: entryId } = request.params as { entry_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const actor = studioActor(request, "getStudioCatalogEntry", await deps.clock.sample(tx));
    if ("refusal" in actor) return actor;
    const row = (await entriesById(tx, [entryId])).get(entryId);
    return row === undefined ? { refusal: "NOT_FOUND" as const } : { row };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioCatalogEntry", studioEntryOf(answer.row));
}

// ---- Changes.

/** The contract's CatalogImageChoice. */
type ImageChoice = { readonly source: "library"; readonly image_id: string } | { readonly source: "placeholder" };

/** The contract's PackInput. */
interface PackInput {
  readonly count: number;
  readonly container?: string;
  readonly size?: { readonly value: number; readonly unit: Unit };
}

/** The images a version holds: `dev`'s placeholder, none, or the library's, the main one and those after it (ADR-084). */
type Chosen = Pick<Content, "image" | "more_image_ids" | "placeholder">;

/** `images`, in order, as a version holds them. */
function chosen(images: readonly NamedImage[]): Chosen {
  const [main, ...more] = images;
  return main === undefined
    ? { placeholder: false }
    : { placeholder: false, image: main, more_image_ids: more.map((image) => image.id) };
}

/**
 * An image choice as a version of entry `entryId` (null for one not made yet) holds it, that image alone, or
 * null when it's refused (INVALID_REQUEST naming `image`): a library image approved, representative, or exact
 * for this entry itself (cat §4.1; T71; ./catalog-images.ts `imagesAllowed`, read without a lock: the
 * database checks it again as the version is written, ADR-054); the placeholder, `dev`'s alone (FQ56).
 */
async function chosenImage(
  tx: postgres.TransactionSql,
  choice: ImageChoice,
  deps: Deps,
  entryId: string | null,
): Promise<Chosen | null> {
  if (choice.source === "placeholder") return deps.environment === "dev" ? { placeholder: true } : null;
  const allowed = await imagesAllowed(tx, [choice.image_id], entryId);
  return allowed === null ? null : chosen(allowed);
}

/**
 * The images a save leaves on the entry (saveCatalogVersion; ADR-084), or the field to name in INVALID_REQUEST: the list
 * given, whole and in its order; the one image given, alone; or, when neither is, what the version the save starts from
 * shows now, so a replacement stays in its place and a withdrawn image goes. A version that had images and shows none any
 * more is refused, so Studio names another (or the placeholder on `dev`).
 */
async function savedImages(
  tx: postgres.TransactionSql,
  body: Pick<ChangeBody, "image" | "image_ids">,
  start: VersionJson,
  deps: Deps,
  entryId: string,
): Promise<Chosen | { readonly param: "image" | "image_ids" }> {
  if (body.image_ids !== undefined) {
    const listed = body.image === undefined ? await imagesAllowed(tx, body.image_ids, entryId) : null;
    return listed === null ? { param: "image_ids" } : chosen(listed);
  }
  if (body.image !== undefined) return (await chosenImage(tx, body.image, deps, entryId)) ?? { param: "image" };
  if (start.image_id === null) return { placeholder: start.placeholder };
  return start.shown_images.length === 0
    ? { param: "image" }
    : chosen(start.shown_images.map(({ id, kind }) => ({ id, kind })));
}

/** The answer when the database refused a version's image that a revocation changed after it was read. */
const imageRaced = { refusal: "INVALID_REQUEST", facts: { param: "image" } } as const;
const imageListRaced = { refusal: "INVALID_REQUEST", facts: { param: "image_ids" } } as const;

/**
 * A title with no letter or digit: nothing to compare or search it by, and no Stage 1 name or label
 * to make from it at its first publication (./catalog-publish.ts), so a creation or a save refuses
 * it (INVALID_REQUEST naming `title`), as Stage 1's proposals refuse such a name.
 */
const unnamed = (title: string): boolean => fold(title) === "";

/** The latest published schema version of a category, or null for none. */
export async function latestSchema(
  tx: postgres.TransactionSql,
  categoryId: string,
): Promise<{ number: number; attributes: Attribute[] } | null> {
  const [row] = await tx<{ number: number; attributes: Attribute[] }[]>`
    SELECT number, attributes FROM app.category_schema
    WHERE category_id = ${categoryId} AND state = 'published'
    ORDER BY number DESC LIMIT 1
  `;
  return row ?? null;
}

async function schemaVersion(
  tx: postgres.TransactionSql,
  categoryId: string,
  number: number,
): Promise<{ number: number; attributes: Attribute[] }> {
  const [row] = await tx<{ number: number; attributes: Attribute[] }[]>`
    SELECT number, attributes FROM app.category_schema WHERE category_id = ${categoryId} AND number = ${number}
  `;
  if (!row) throw new Error("catalog-entries: a version follows a schema version that's gone");
  return row;
}

/**
 * The schema version a draft follows (docs/plans/stage-2-catalog.md section 2.1): the first of
 * `candidates` (the latest published, then the one the draft started from) that what it states fits,
 * or the field to name in INVALID_REQUEST.
 */
function followed(
  content: Content,
  candidates: readonly { number: number; attributes: Attribute[] }[],
): { number: number; attributes: Attribute[] } | { param: "attributes" | "required_attribute_keys" } {
  let attributesFitOne = false;
  for (const candidate of candidates) {
    if (!attributesFit(content.attributes, candidate.attributes)) continue;
    attributesFitOne = true;
    if (requiredKeysFit(content.required_attribute_keys ?? [], candidate.attributes)) return candidate;
  }
  return { param: attributesFitOne ? "required_attribute_keys" : "attributes" };
}

/**
 * Writes `content` as the entry's draft: a new version when it has none, else its draft saved again.
 * False, with the transaction to roll back, when the database refused its image: revoked or changed
 * after the command read it (./catalog-images.ts `imageRefused`).
 */
async function writeDraft(
  tx: postgres.TransactionSql,
  entry: { readonly id: string; readonly kind: Kind; readonly category_id: string },
  content: Content,
  schema: number,
  hasDraft: boolean,
  at: string,
  by: string,
): Promise<boolean> {
  try {
    await writeVersion(tx, entry, content, schema, hasDraft, at, by);
    return true;
  } catch (error) {
    if (imageRefused(error)) return false;
    throw error;
  }
}

async function writeVersion(
  tx: postgres.TransactionSql,
  entry: { readonly id: string; readonly kind: Kind; readonly category_id: string },
  content: Content,
  schema: number,
  hasDraft: boolean,
  at: string,
  by: string,
): Promise<void> {
  const fields = {
    ready: content.ready_for_review,
    title: content.title,
    brand: content.brand ?? null,
    model: content.model ?? null,
    grade: content.grade ?? null,
    gtin: content.gtin ?? null,
    generic: content.generic ?? null,
    count: content.pack?.count ?? null,
    container: content.pack?.container ?? null,
    size: content.pack?.size === undefined ? null : String(content.pack.size.value),
    unit: content.pack?.size?.unit ?? null,
    attributes: tx.json(content.attributes),
    keys: content.required_attribute_keys === undefined ? null : [...content.required_attribute_keys],
    conditions: content.conditions === undefined ? null : [...content.conditions],
    aliases: [...content.aliases],
    image: content.image?.id ?? null,
    imageKind: content.image?.kind ?? null,
    more: [...(content.more_image_ids ?? [])],
  };
  if (hasDraft) {
    await tx`
      UPDATE app.catalog_version
      SET ready_for_review = ${fields.ready}, schema_version = ${schema}, title = ${fields.title},
          brand = ${fields.brand}, model = ${fields.model}, grade = ${fields.grade}, gtin = ${fields.gtin},
          generic = ${fields.generic}, pack_count = ${fields.count}, pack_container = ${fields.container},
          size_value = ${fields.size}::numeric, size_unit = ${fields.unit}, attributes = ${fields.attributes},
          required_attribute_keys = ${fields.keys}::text[], conditions = ${fields.conditions}::text[],
          aliases = ${fields.aliases}::text[], image_id = ${fields.image}, image_kind = ${fields.imageKind},
          more_image_ids = ${fields.more}::text[], placeholder = ${content.placeholder}, saved_at = ${at}, saved_by = ${by}
      WHERE entry_id = ${entry.id} AND state = 'draft'
    `;
    return;
  }
  await tx`
    INSERT INTO app.catalog_version (entry_id, kind, category_id, number, state, ready_for_review, schema_version,
                                     title, brand, model, grade, gtin, generic, pack_count, pack_container,
                                     size_value, size_unit, attributes, required_attribute_keys, conditions, aliases,
                                     image_id, image_kind, more_image_ids, placeholder, saved_at, saved_by)
    SELECT ${entry.id}, ${entry.kind}, ${entry.category_id}, COALESCE(max(number), 0) + 1, 'draft', ${fields.ready},
           ${schema}, ${fields.title}, ${fields.brand}, ${fields.model}, ${fields.grade}, ${fields.gtin},
           ${fields.generic}, ${fields.count}, ${fields.container}, ${fields.size}::numeric, ${fields.unit},
           ${fields.attributes}, ${fields.keys}::text[], ${fields.conditions}::text[], ${fields.aliases}::text[],
           ${fields.image}, ${fields.imageKind}, ${fields.more}::text[], ${content.placeholder}, ${at}, ${by}
    FROM app.catalog_version WHERE entry_id = ${entry.id}
  `;
}

const packFacts = (pack: PackInput): PackFacts => ({
  count: pack.count,
  ...(pack.container === undefined ? {} : { container: pack.container }),
  ...(pack.size === undefined ? {} : { size: { value: pack.size.value, unit: pack.size.unit } }),
});

interface FamilyBody {
  readonly category_id: string;
  readonly title: string;
  readonly attributes?: ValueInput[];
  readonly required_attribute_keys?: string[];
  readonly aliases?: string[];
  readonly image?: ImageChoice;
}

/**
 * A new family, as a draft (createCatalogFamily; cat §2.1): in any category that has a published
 * schema (an inactive category may hold entries; part 4's search lists only offered categories, while
 * getCatalogEntry reads an entry whatever its category's state, as Stage 1's getVariant does, so a
 * request or an offer that names it stays readable), its
 * stated and required attributes from that schema's latest version.
 */
export async function createCatalogFamily(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as FamilyBody;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerOf(request),
    operationId: "createCatalogFamily",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: postgres.TransactionSql): Promise<Refusing> => {
      const actor = studioActor(request, "createCatalogFamily", await deps.clock.sample(tx));
      return "refusal" in actor ? actor : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "createCatalogFamily", now);
    if ("refusal" in actor) return actor;
    const [category] = await tx`SELECT 1 FROM app.category WHERE id = ${body.category_id}`;
    if (category === undefined) return { refusal: "NOT_FOUND", facts: { param: "category_id" } };
    const schema = await latestSchema(tx, body.category_id);
    if (schema === null) return { refusal: "INVALID_REQUEST", facts: { param: "category_id" } };
    // A new entry has no id yet, so an exact image (its own variant's alone) waits for a save.
    const image: Chosen | null =
      body.image === undefined ? { placeholder: false } : await chosenImage(tx, body.image, deps, null);
    if (image === null) return { refusal: "INVALID_REQUEST", facts: { param: "image" } };
    if (unnamed(body.title)) return { refusal: "INVALID_REQUEST", facts: { param: "title" } };
    const content: Content = {
      title: body.title,
      attributes: body.attributes ?? [],
      required_attribute_keys: body.required_attribute_keys ?? [],
      aliases: body.aliases ?? [],
      ...image,
      ready_for_review: false,
    };
    const follows = followed(content, [schema]);
    if ("param" in follows) return { refusal: "INVALID_REQUEST", facts: { param: follows.param } };
    const entry = { id: newId("prd"), kind: "family" as const, category_id: body.category_id };
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      INSERT INTO app.catalog_entry (id, kind, category_id, family_id, version, created_at, updated_at)
      VALUES (${entry.id}, 'family', ${entry.category_id}, NULL, 1, ${at}, ${at})
    `;
    if (!(await writeDraft(tx, entry, content, follows.number, false, at, actor.userId))) return imageRaced;
    await audit(tx, {
      actorId: actor.userId,
      action: "catalog_entry.create",
      targetType: "catalog_entry",
      targetId: entry.id,
      reason: null,
      requestId: request.id,
      now,
    });
    return {
      ok: { status: 201, audience: "studio", schema: "StudioCatalogEntry", value: await readBack(tx, entry.id), now },
    };
  });
}

interface VariantBody {
  readonly family_id: string;
  readonly title: string;
  readonly brand?: string;
  readonly model?: string;
  readonly grade?: string;
  readonly gtin?: string;
  readonly generic: boolean;
  readonly pack: PackInput;
  readonly attributes: ValueInput[];
  readonly conditions: Condition[];
  readonly aliases?: string[];
  readonly image?: ImageChoice;
}

/**
 * A new variant, as a draft, in a family (createCatalogVariant; cat §2.1; FQ53, FQ158): exact with a
 * brand, and a model when the goods have one, or generic with neither; without a model, every attribute
 * the schema requires; its attributes from its category's latest published schema. The family is shared, so it isn't discarded while the
 * variant is made, and discardCatalogDraft refuses it afterwards while the variant lives; an archived
 * family takes none.
 */
export async function createCatalogVariant(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as VariantBody;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  const receipt = {
    callerId: callerOf(request),
    operationId: "createCatalogVariant",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: postgres.TransactionSql): Promise<Refusing> => {
      const actor = studioActor(request, "createCatalogVariant", await deps.clock.sample(tx));
      return "refusal" in actor ? actor : undefined;
    },
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // The policy before any lock, so a role it refuses holds nothing; again after the lock (T54).
    const first = studioActor(request, "createCatalogVariant", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const [family] = await tx<{ category_id: string; archived: boolean }[]>`
      SELECT category_id, archived_at IS NOT NULL AS archived FROM app.catalog_entry
      WHERE id = ${body.family_id} AND kind = 'family'
      FOR SHARE
    `;
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "createCatalogVariant", now);
    if ("refusal" in actor) return actor;
    if (!family) return { refusal: "NOT_FOUND", facts: { param: "family_id" } };
    if (family.archived) return { refusal: "INVALID_REQUEST", facts: { param: "family_id" } };
    // A new entry has no id yet, so an exact image (its own variant's alone) waits for a save.
    const image: Chosen | null =
      body.image === undefined ? { placeholder: false } : await chosenImage(tx, body.image, deps, null);
    if (image === null) return { refusal: "INVALID_REQUEST", facts: { param: "image" } };
    if (unnamed(body.title)) return { refusal: "INVALID_REQUEST", facts: { param: "title" } };
    const content: Content = {
      title: body.title,
      ...(body.brand === undefined ? {} : { brand: body.brand }),
      ...(body.model === undefined ? {} : { model: body.model }),
      ...(body.grade === undefined ? {} : { grade: body.grade }),
      ...(body.gtin === undefined ? {} : { gtin: body.gtin }),
      generic: body.generic,
      pack: packFacts(body.pack),
      attributes: body.attributes,
      conditions: body.conditions,
      aliases: body.aliases ?? [],
      ...image,
      ready_for_review: false,
    };
    const kind = kindProblem(content);
    if (kind !== null) return { refusal: "INVALID_REQUEST", facts: { param: kind } };
    const schema = await latestSchema(tx, family.category_id);
    if (schema === null) throw new Error("catalog-entries: a family's category has no published schema");
    const follows = followed(content, [schema]);
    if ("param" in follows) return { refusal: "INVALID_REQUEST", facts: { param: follows.param } };
    if (!identified(content, follows.attributes)) {
      return { refusal: "INVALID_REQUEST", facts: { param: "attributes" } };
    }
    const entry = { id: newId("var"), kind: "variant" as const, category_id: family.category_id };
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      INSERT INTO app.catalog_entry (id, kind, category_id, family_id, version, created_at, updated_at)
      VALUES (${entry.id}, 'variant', ${entry.category_id}, ${body.family_id}, 1, ${at}, ${at})
    `;
    if (!(await writeDraft(tx, entry, content, follows.number, false, at, actor.userId))) return imageRaced;
    await audit(tx, {
      actorId: actor.userId,
      action: "catalog_entry.create",
      targetType: "catalog_entry",
      targetId: entry.id,
      reason: null,
      requestId: request.id,
      now,
    });
    return {
      ok: { status: 201, audience: "studio", schema: "StudioCatalogEntry", value: await readBack(tx, entry.id), now },
    };
  });
}

/** The contract's CatalogVersionChange. */
interface ChangeBody {
  readonly title?: string;
  readonly brand?: string;
  readonly model?: string;
  readonly grade?: string;
  readonly generic?: boolean;
  readonly pack?: PackInput;
  readonly gtin?: string;
  readonly attributes?: ValueInput[];
  readonly required_attribute_keys?: string[];
  readonly conditions?: Condition[];
  readonly aliases?: string[];
  readonly image?: ImageChoice;
  readonly image_ids?: string[];
  readonly ready_for_review?: boolean;
}

/** The fields only a variant's version holds, and only a family's. */
const VARIANT_FIELDS = ["brand", "model", "grade", "generic", "pack", "gtin", "conditions"] as const;
const FAMILY_FIELDS = ["required_attribute_keys"] as const;

/**
 * The entry locked for a change: its kind, category, version and whether it's archived, or null for
 * none. `FOR NO KEY UPDATE`: a change writes only the version, `updated_at` and `archived_at`. A
 * variant created in a family takes the family `FOR SHARE` (createCatalogVariant), so it and a change
 * of that family wait for each other; so do Studio's accept, a variant's publication and archive
 * (`lockEntryAndFamily`) and a merge (ADR-051).
 */
export async function lockEntry(
  tx: postgres.TransactionSql,
  entryId: string,
): Promise<{ kind: Kind; category_id: string; version: number; archived: boolean } | null> {
  const [row] = await tx<{ kind: Kind; category_id: string; version: number; archived: boolean }[]>`
    SELECT kind, category_id, version, archived_at IS NOT NULL AS archived
    FROM app.catalog_entry WHERE id = ${entryId}
    FOR NO KEY UPDATE
  `;
  return row ?? null;
}

/** The order rows of one kind are locked in (ADR-051): by code point. */
export const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * An entry locked for a change (`lockEntry`) and, for a variant, its family `FOR SHARE`, in code-point
 * order (ADR-051): a family's change or archive and its variant's publication, archive or merge wait
 * for each other, so a family's archive counts variants none of which is moving.
 */
export async function lockEntryAndFamily(
  tx: postgres.TransactionSql,
  entryId: string,
  familyId: string | null,
): Promise<void> {
  for (const id of [entryId, ...(familyId === null ? [] : [familyId])].sort(byCodePoint)) {
    if (id === entryId) await lockEntry(tx, id);
    else await tx`SELECT 1 FROM app.catalog_entry WHERE id = ${id} FOR SHARE`;
  }
}

/**
 * Saves the entry's next version as its draft (saveCatalogVersion; cat §2.3, §8.2, §11.2; T64;
 * CAT-07): from its draft, else from its latest published version, with the fields given. A field
 * the entry's kind doesn't hold answers INVALID_REQUEST naming it. Until the first publication, a
 * variant is exact or generic (FQ53, FQ158); after it, the material rule (./catalog-entry-rules.ts). The
 * draft follows the category's latest published schema version when what it states fits it, else
 * the version it started from.
 */
export async function saveCatalogVersion(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { entry_id: entryId } = request.params as { entry_id: string };
  const body = request.body as ChangeBody;
  const expected = ifMatch(request.headers["if-match"]);
  return runCommand(deps, reply, undefined, async (tx): Promise<Outcome> => {
    // The policy before any lock, so a role it refuses holds nothing; again after the lock (T54).
    const first = studioActor(request, "saveCatalogVersion", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const locked = await lockEntry(tx, entryId);
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "saveCatalogVersion", now);
    if ("refusal" in actor) return actor;
    if (locked === null) return { refusal: "NOT_FOUND" };
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (locked.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
    if (locked.archived) return { refusal: "STATE_CONFLICT" };
    const foreign = (locked.kind === "family" ? VARIANT_FIELDS : FAMILY_FIELDS).find(
      (field) => body[field] !== undefined,
    );
    if (foreign !== undefined) return { refusal: "INVALID_REQUEST", facts: { param: foreign } };
    if (body.title !== undefined && unnamed(body.title))
      return { refusal: "INVALID_REQUEST", facts: { param: "title" } };
    const row = (await entriesById(tx, [entryId])).get(entryId);
    if (row === undefined) throw new Error("catalog-entries: the entry went missing under its lock");
    const start = row.draft ?? row.published;
    if (start === null) throw new Error("catalog-entries: an entry neither archived nor with a version");
    const images = await savedImages(tx, body, start, deps, entryId);
    if ("param" in images) return { refusal: "INVALID_REQUEST", facts: { param: images.param } };
    const base = saidOf(start);
    const next: Content = {
      ...base,
      ...images,
      ...(body.title === undefined ? {} : { title: body.title }),
      ...(body.brand === undefined ? {} : { brand: body.brand }),
      ...(body.model === undefined ? {} : { model: body.model }),
      ...(body.grade === undefined ? {} : { grade: body.grade }),
      ...(body.generic === undefined ? {} : { generic: body.generic }),
      ...(body.pack === undefined ? {} : { pack: packFacts(body.pack) }),
      ...(body.gtin === undefined ? {} : { gtin: body.gtin }),
      ...(body.attributes === undefined ? {} : { attributes: body.attributes }),
      ...(body.required_attribute_keys === undefined ? {} : { required_attribute_keys: body.required_attribute_keys }),
      ...(body.conditions === undefined ? {} : { conditions: body.conditions }),
      ...(body.aliases === undefined ? {} : { aliases: body.aliases }),
      ready_for_review: body.ready_for_review ?? (row.draft === null ? false : base.ready_for_review),
    };
    if (row.published === null) {
      const kind = locked.kind === "variant" ? kindProblem(next) : null;
      if (kind !== null) return { refusal: "INVALID_REQUEST", facts: { param: kind } };
    } else {
      const changed = materialChange(locked.kind, contentOf(row.published), next);
      if (changed !== null) return { refusal: "MATERIAL_CHANGE", facts: { param: changed } };
    }
    const latest = await latestSchema(tx, locked.category_id);
    if (latest === null) throw new Error("catalog-entries: an entry's category has no published schema");
    const candidates =
      latest.number === start.schema_version
        ? [latest]
        : [latest, await schemaVersion(tx, locked.category_id, start.schema_version)];
    const follows = followed(next, candidates);
    if ("param" in follows) return { refusal: "INVALID_REQUEST", facts: { param: follows.param } };
    if (row.published === null && locked.kind === "variant" && !identified(next, follows.attributes)) {
      return { refusal: "INVALID_REQUEST", facts: { param: "attributes" } };
    }
    const at = pgInstant(now.epochMicroseconds);
    const written = await writeDraft(
      tx,
      { id: entryId, kind: locked.kind, category_id: locked.category_id },
      next,
      follows.number,
      row.draft !== null,
      at,
      actor.userId,
    );
    if (!written) return body.image_ids === undefined ? imageRaced : imageListRaced;
    await tx`UPDATE app.catalog_entry SET version = version + 1, updated_at = ${at} WHERE id = ${entryId}`;
    await audit(tx, {
      actorId: actor.userId,
      action: "catalog_entry.save",
      targetType: "catalog_entry",
      targetId: entryId,
      reason: null,
      requestId: request.id,
      now,
    });
    return {
      ok: { status: 200, audience: "studio", schema: "StudioCatalogEntry", value: await readBack(tx, entryId), now },
    };
  });
}

/** The policy, then the entry, so a guessed id learns nothing from a missing header (T7). */
export async function refusalBefore(
  deps: Deps,
  request: FastifyRequest,
  operationId: string,
  entryId: string,
  tx: postgres.TransactionSql,
): Promise<Refusing> {
  const actor = studioActor(request, operationId, await deps.clock.sample(tx));
  if ("refusal" in actor) return actor;
  const [found] = await tx`SELECT 1 FROM app.catalog_entry WHERE id = ${entryId}`;
  return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
}

/**
 * Discards the entry's draft as read (discardCatalogDraft; S02; cat §11.1): a published entry keeps
 * its published version; an entry never published is archived as never published, which no public
 * read finds. A family never published that still has variants not archived answers STATE_CONFLICT:
 * Studio discards those first, so no variant is left in a family that can't be published. Nothing is
 * deleted.
 */
export async function discardCatalogDraft(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { entry_id: entryId } = request.params as { entry_id: string };
  const expected = ifMatch(request.headers["if-match"]);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin((tx) => refusalBefore(deps, request, "discardCatalogDraft", entryId, tx));
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerOf(request),
    operationId: "discardCatalogDraft",
    key,
    hash: requestHash(request.method, request.url, request.body),
    // The key reused on an entry that doesn't exist answers as that entry does (T7).
    mayReplay: (tx: postgres.TransactionSql) => refusalBefore(deps, request, "discardCatalogDraft", entryId, tx),
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    // The policy before any lock, so a role it refuses holds nothing; again after the lock (T54).
    const first = studioActor(request, "discardCatalogDraft", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const locked = await lockEntry(tx, entryId);
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "discardCatalogDraft", now);
    if ("refusal" in actor) return actor;
    if (locked === null) return { refusal: "NOT_FOUND" };
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (locked.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: locked.version } };
    if (locked.kind === "family") {
      // Read after the family's lock, which a variant's creation waits for (`FOR SHARE`).
      const [held] = await tx<{ held: boolean }[]>`
        SELECT NOT EXISTS (SELECT 1 FROM app.catalog_version WHERE entry_id = ${entryId} AND state = 'published')
               AND EXISTS (SELECT 1 FROM app.catalog_entry WHERE family_id = ${entryId} AND archived_at IS NULL)
               AS held
      `;
      if (held?.held === true) return { refusal: "STATE_CONFLICT" };
    }
    const discarded = await tx`
      UPDATE app.catalog_version SET state = 'discarded' WHERE entry_id = ${entryId} AND state = 'draft' RETURNING 1
    `;
    if (discarded.length === 0) return { refusal: "STATE_CONFLICT" };
    const at = pgInstant(now.epochMicroseconds);
    await tx`
      UPDATE app.catalog_entry
      SET version = version + 1, updated_at = ${at},
          archived_at = CASE WHEN archived_at IS NOT NULL
                               OR EXISTS (SELECT 1 FROM app.catalog_version v
                                          WHERE v.entry_id = ${entryId} AND v.state = 'published')
                             THEN archived_at ELSE ${at}::timestamptz END
      WHERE id = ${entryId}
    `;
    await audit(tx, {
      actorId: actor.userId,
      action: "catalog_entry.discard",
      targetType: "catalog_entry",
      targetId: entryId,
      reason: null,
      requestId: request.id,
      now,
    });
    return {
      ok: { status: 201, audience: "studio", schema: "StudioCatalogEntry", value: await readBack(tx, entryId), now },
    };
  });
}

// ---- The public read.

/** What a public card names about its entry besides the version it reads. */
export interface CardEntry {
  readonly id: string;
  readonly kind: Kind;
  readonly category_id: string;
  readonly family_id: string | null;
  readonly archived: boolean;
  readonly family_title: string | null;
  readonly merged_id: string | null;
  readonly merged_title: string | null;
}

interface PublicRow extends CardEntry {
  readonly published: VersionJson;
}

/** Where a card's image squares are read: the environment's storage host (./catalog-images.ts `sizesOf`). */
type Squares = Pick<StorageAdapter, "publicUrl">;

/** The card's `image`: the main one its version shows now, with its squares made, or none (the placeholder). */
export function imageField(version: Pick<VersionJson, "shown_images">, storage: Squares): Record<string, unknown> {
  const main = mainImage(version);
  return main === null ? {} : { image: catalogImageOf(storage, main) };
}

/** A product read alone's `images` (ADR-084): one to five, in Studio's order, the first its `image`; none with none. */
export function imagesField(version: Pick<VersionJson, "shown_images">, storage: Squares): Record<string, unknown> {
  const images = readyImages(version);
  return images.length === 0 ? {} : { images: images.map((image) => catalogImageOf(storage, image)) };
}

/** The contract's CatalogVariantSummary's fields, from a published version. */
export function variantCard(id: string, version: VersionJson, storage: Squares): Record<string, unknown> {
  const content = contentOf(version);
  if (content.pack === undefined) throw new Error("catalog-entries: a published variant without its pack");
  return {
    id,
    title: content.title,
    attributes: valuesOf(content.attributes, version.schema),
    ...imageField(version, storage),
    ...(content.brand === undefined ? {} : { brand: content.brand }),
    ...(content.model === undefined ? {} : { model: content.model }),
    ...(content.grade === undefined ? {} : { grade: content.grade }),
    generic: content.generic === true,
    pack: packJson(content.pack),
  };
}

/** A family's published variants not archived, by published title, as its public card lists them. */
export async function publishedVariants(
  sql: Sql,
  familyId: string,
): Promise<{ readonly id: string; readonly published: VersionJson }[]> {
  return sql<{ id: string; published: VersionJson }[]>`
    SELECT e.id, published.version AS published
    FROM app.catalog_entry e
    JOIN LATERAL (${versionOf(sql, sql`e.id`, "published")}) published ON true
    WHERE e.family_id = ${familyId} AND e.archived_at IS NULL
    ORDER BY published.version OPERATOR(pg_catalog.->>) 'title' COLLATE app.fr, e.id
  `;
}

/**
 * The contract's CatalogEntry: `entry` as the public read gives it from `version` (its latest
 * published one; the publication's preview passes its draft, so the mobile preview reads exactly what
 * will be published), with, for a family, its `variants`, or without when they're null (a search's
 * card); and with every image it shows when `everyImage` (an entry read alone, ADR-084). Null for a
 * variant with no family title.
 */
export function publicCard(
  entry: CardEntry,
  version: VersionJson,
  variants: readonly { readonly id: string; readonly published: VersionJson }[] | null,
  storage: Squares,
  everyImage = false,
): Record<string, unknown> | null {
  const common = {
    status: entry.archived ? "archived" : "published",
    version: version.number,
    category_id: entry.category_id,
    schema_version: version.schema_version,
    ...(everyImage ? imagesField(version, storage) : {}),
  };
  if (entry.kind === "family") {
    return {
      kind: "family",
      id: entry.id,
      title: version.title,
      attributes: valuesOf(version.attributes, version.schema),
      ...imageField(version, storage),
      ...common,
      required_attribute_keys: version.required_attribute_keys ?? [],
      ...(variants === null
        ? {}
        : { variants: variants.map((variant) => variantCard(variant.id, variant.published, storage)) }),
    };
  }
  if (entry.family_id === null || entry.family_title === null) return null;
  return {
    kind: "variant",
    ...variantCard(entry.id, version, storage),
    ...common,
    family: { id: entry.family_id, title: entry.family_title },
    conditions: version.conditions ?? [],
    ...(entry.merged_id === null || entry.merged_title === null
      ? {}
      : { merged_into: { id: entry.merged_id, title: entry.merged_title } }),
  };
}

/**
 * A published entry (getCatalogEntry; public; cat §2.3): its latest published version, published or
 * archived (an archived entry stays readable for the snapshots that name it), a family with its
 * published variants by title, a variant with its family by its published title and the published
 * variant Stage 1 merged it into. An entry never published, a draft, an alias, an operator and a
 * barcode never reach it: NOT_FOUND, as for no entry (T7).
 */
export async function getCatalogEntry(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { entry_id: entryId } = request.params as { entry_id: string };
  const cards = await deps.sql.begin((tx) => publicCards(tx, [entryId], deps.storage, true));
  const card = cards.get(entryId);
  if (card === undefined) return problem(reply, "NOT_FOUND");
  return send(reply, 200, "everyone", "CatalogEntry", card);
}

/**
 * The public cards of the entries among `ids`, by id, as getCatalogEntry gives each one; an entry it
 * answers NOT_FOUND for (never published, or a variant whose family has no published title) has none.
 * Also a resolved suggestion's entry, as its buyer checks it (./suggestions.ts), a card with its main
 * image alone: `everyImage` is for an entry read alone.
 */
export async function publicCards(
  tx: Sql,
  ids: readonly string[],
  storage: Squares,
  everyImage = false,
): Promise<Map<string, Record<string, unknown>>> {
  const cards = new Map<string, Record<string, unknown>>();
  if (ids.length === 0) return cards;
  const rows = await tx<PublicRow[]>`
    SELECT e.id, e.kind, e.category_id, e.family_id, e.archived_at IS NOT NULL AS archived,
           published.version AS published,
           (SELECT f.title FROM app.catalog_version f WHERE f.entry_id = e.family_id AND f.state = 'published'
            ORDER BY f.number DESC LIMIT 1) AS family_title,
           merged.merged_id, merged.merged_title
    FROM app.catalog_entry e
    JOIN LATERAL (${versionOf(tx, tx`e.id`, "published")}) published ON true
    LEFT JOIN LATERAL (${mergedInto(tx, tx`e.id`)}) merged ON true
    WHERE e.id = ANY(${[...ids]})
  `;
  for (const row of rows) {
    // An archived family's variants stay published but leave its browse (the contract's
    // CatalogArchivePreview `affected.variants`): its card lists none.
    const variants = row.kind === "family" && !row.archived ? await publishedVariants(tx, row.id) : [];
    // A variant publishes only once its family has (./catalog-checks.ts `family`; Stage 1's rows were
    // adopted together), so a variant whose family has no published version is never public.
    const card = publicCard(row, row.published, variants, storage, everyImage);
    if (card !== null) cards.set(row.id, card);
  }
  return cards;
}
