// The shared catalog and a shop's proposals of a missing product (the contract's searchVariants,
// getVariant, proposeVariant and listCatalogProposals; spec §6, §9, §18, §26; ux §08; M07; cat §6.1,
// §6.2; ADR-010; FQ54; T6, T7, T9, T13, T19, T20, T24, T54; docs/plans/stage-1-catalog.md,
// docs/plans/stage-2-submissions.md).
//
// The catalog is public: anyone, a guest included, searches it and reads a variant (T19). A proposal
// comes from one branch, from someone whose tasks there name a variant (`decide`'s
// `catalog.propose`), and is read back by the staff of that branch (the owner, every branch's). Its
// photos are the proposer's own ready `catalog_photo` uploads, attached under the uploads' lock, read
// through signed URLs signed after the transaction (T24). Its note is for Studio alone. Since slice 2d
// it names its condition, its reference and the category's attributes, may carry the shop's consent to
// its registration on approval, and is read with its exchanges with Studio (./submissions.ts writes
// those, the answer and the withdrawal).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import type { Person } from "./authz/actor.ts";
import { decide } from "./authz/decide.ts";
import {
  equivalenceKey,
  fold,
  searchWords,
  variantLabel,
  type Pack,
  type PackSize,
  type Spec,
  type VariantFacts,
} from "./catalog-text.ts";
import { idempotencyKey, requestHash, runCommand, type Outcome, type Refusing } from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { photoList, signPhotos, type PhotoFacts } from "./photos.ts";
import { allowed, branchFacts, type Refused } from "./pro.ts";
import { holdsPhoneNumber } from "@monbro/domain/text";
import { send } from "./respond.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";
import { lockUploads } from "./uploads.ts";
import { latestSchema, valuesOf } from "./catalog-entries.ts";
import { attributesFit, type Condition, type ValueInput } from "./catalog-entry-rules.ts";
import type { Attribute } from "./category-schema.ts";

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

// ---- Variants.

export interface VariantRow {
  id: string;
  label: string;
  product_id: string;
  product_name: string;
  category_id: string;
  brand: string | null;
  grade: string | null;
  pack_count: number;
  pack_container: string | null;
  size_value: string | null;
  size_unit: PackSize["unit"] | null;
  specs: Spec[];
  status: string;
  merged_into: string | null;
  merged_label: string | null;
  version: number;
}

/** The pack as the contract has it, from a row's columns. */
export function packOf(row: {
  pack_count: number;
  pack_container: string | null;
  size_value: string | null;
  size_unit: PackSize["unit"] | null;
}): Pack {
  return {
    count: row.pack_count,
    ...(row.pack_container === null ? {} : { container: row.pack_container }),
    ...(row.size_value === null || row.size_unit === null
      ? {}
      : { size: { value: Number(row.size_value), unit: row.size_unit } }),
  };
}

/** A variant as everyone reads it (the contract's Variant). */
export function variantOf(row: VariantRow): Record<string, unknown> {
  return {
    id: row.id,
    label: row.label,
    product_id: row.product_id,
    product_name: row.product_name,
    category_id: row.category_id,
    ...(row.brand === null ? {} : { brand: row.brand }),
    ...(row.grade === null ? {} : { grade: row.grade }),
    pack: packOf(row),
    specs: row.specs.map((spec) => ({ key: spec.key, label: spec.label, value: spec.value })),
    status: row.status,
    ...(row.merged_into === null ? {} : { merged_into: { id: row.merged_into, label: row.merged_label } }),
    version: row.version,
  };
}

/** The variants named by `ids`, by id, whatever their status. */
export async function variantsById(
  tx: postgres.TransactionSql | postgres.Sql,
  ids: readonly string[],
): Promise<Map<string, VariantRow>> {
  if (ids.length === 0) return new Map();
  const rows = await tx<VariantRow[]>`
    SELECT v.id, v.label, v.product_id, p.name AS product_name, p.category_id, v.brand, v.grade, v.pack_count,
           v.pack_container, v.size_value::text AS size_value, v.size_unit, v.specs, v.status, v.merged_into,
           m.label AS merged_label, v.version
    FROM app.variant v
    JOIN app.product p ON p.id = v.product_id
    LEFT JOIN app.variant m ON m.id = v.merged_into
    WHERE v.id = ANY(${[...ids]})
  `;
  return new Map(rows.map((row) => [row.id, row]));
}

/**
 * The catalog's search (searchVariants; M07: search the exact pack): active variants in a category
 * that's offered (listCategories; with `category_id`, it or one under it), each word of `q` starting a word of the variant's folded text, in
 * any case and with or without accents ("parfum" finds "parfumé"); a number only as a whole number
 * ("5" finds "5 kg" and "5kg", never "25 kg"). More words matching a whole word first, then by label
 * in French order, then by id. The cursor is the last variant's id: its place is computed again for
 * the same words, whatever happened to it since, so a page never repeats or skips one that stays.
 */
export async function searchVariants(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const query = request.query as { q?: string; category_id?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const words = query.q === undefined ? [] : searchWords(query.q);
  // A search of nothing but punctuation has no word to find: nothing matches it.
  if (query.q !== undefined && words.length === 0) return send(reply, 200, "everyone", "VariantPage", { items: [] });
  const category = query.category_id ?? null;
  const answer = await deps.sql.begin(async (tx) => {
    let after: { rank: number; label: string; id: string } | null = null;
    if (query.cursor !== undefined) {
      if (!ID.test(query.cursor)) return { invalid: "cursor" };
      const [from] = await tx<{ rank: number; label: string }[]>`
        SELECT v.label,
               (SELECT count(*)::int FROM unnest(${words}::text[]) w
                WHERE pg_catalog.strpos(' ' || v.search_text || ' ', ' ' || w || ' ') > 0) AS rank
        FROM app.variant v WHERE v.id = ${query.cursor}
      `;
      if (!from) return { invalid: "cursor" };
      after = { rank: from.rank, label: from.label, id: query.cursor };
    }
    const rows = await tx<{ id: string }[]>`
      SELECT q.id FROM (
        SELECT v.id, v.label,
               (SELECT count(*)::int FROM unnest(${words}::text[]) w
                WHERE pg_catalog.strpos(' ' || v.search_text || ' ', ' ' || w || ' ') > 0) AS rank
        FROM app.variant v
        JOIN app.product p ON p.id = v.product_id
        WHERE v.status = 'active'
          AND p.category_id IN (
            -- Offered categories; with one named, it and the categories under it, three deep at most.
            SELECT c.id FROM app.category c LEFT JOIN app.category up ON up.id = c.parent_id
            WHERE app.category_offered(c.id)
              AND (${category}::text IS NULL OR ${category} IN (c.id, c.parent_id, up.parent_id)))
          AND NOT EXISTS (
            SELECT 1 FROM unnest(${words}::text[]) w WHERE NOT app.starts_a_word(v.search_text, w)
          )
      ) q
      WHERE ${after === null}
         OR q.rank < ${after?.rank ?? 0}
         OR (q.rank = ${after?.rank ?? 0}
             AND (q.label COLLATE app.fr > ${after?.label ?? ""}
                  OR (q.label = ${after?.label ?? ""} AND q.id > ${after?.id ?? ""})))
      ORDER BY q.rank DESC, q.label COLLATE app.fr, q.id
      LIMIT ${limit + 1}
    `;
    const shown = rows.slice(0, limit);
    const variants = await variantsById(
      tx,
      shown.map((row) => row.id),
    );
    return { shown, variants, more: rows.length > limit };
  });
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  const items = answer.shown.flatMap((row) => {
    const variant = answer.variants.get(row.id);
    return variant === undefined ? [] : [variantOf(variant)];
  });
  const last = answer.more ? answer.shown.at(-1) : undefined;
  return send(reply, 200, "everyone", "VariantPage", {
    items,
    ...(last === undefined ? {} : { next_cursor: last.id }),
  });
}

/** Any variant, merged or archived too, as the catalog has it now (getVariant). */
export async function getVariant(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { variant_id: variantId } = request.params as { variant_id: string };
  const variant = (await variantsById(deps.sql, [variantId])).get(variantId);
  if (variant === undefined) return problem(reply, "NOT_FOUND");
  return send(reply, 200, "everyone", "Variant", variantOf(variant));
}

// ---- Proposals.

/** What a shop proposes (the contract's ProposedVariantInput). */
export interface Proposed {
  readonly category_id: string;
  readonly product_name: string;
  readonly brand?: string;
  readonly grade?: string;
  readonly model?: string;
  readonly gtin?: string;
  readonly pack: Pack;
  readonly specs: readonly Spec[];
  readonly attributes?: readonly ValueInput[];
}

interface ProposalBody {
  readonly branch_id: string;
  readonly proposed: Proposed;
  readonly condition?: Condition;
  readonly register_if_approved?: true;
  readonly photo_upload_ids?: readonly string[];
  readonly note?: string;
}

/** A proposal's fields as the catalog's text reads them. */
export function factsOf(proposed: {
  product_name: string;
  brand?: string | undefined;
  grade?: string | undefined;
  pack: Pack;
  specs: readonly Spec[];
}): VariantFacts {
  return {
    productName: proposed.product_name,
    brand: proposed.brand,
    grade: proposed.grade,
    pack: proposed.pack,
    specs: proposed.specs,
  };
}

/** The longest label or equivalence key the catalog keeps (db/migrations/0010: `variant.label`, `equivalence_key`). */
export const CATALOG_TEXT_MAX = 2000;
/** The largest pack count the database keeps (`pack_count`, an integer column). */
const COUNT_MAX = 2_147_483_647;

/** Text that names something unfit for the catalog: a phone number in it (T13), or no letter or digit to compare. */
function unfit(text: string | undefined): boolean {
  return text !== undefined && (holdsPhoneNumber(text) || fold(text) === "");
}

/**
 * What's wrong with a proposal's text, by its field (the contract's ApiError `param`), judged once the
 * policy has passed (T7): text that becomes the catalog's public label refuses a phone number (T13),
 * and needs a letter or a digit to be compared; two specs can't share a key; a count the database
 * can't hold. Then the label as a whole (`proposed`): the fields it joins can't make a number between
 * them, and it and the equivalence key must fit what the catalog keeps.
 */
export function proposalFault(proposed: Proposed): string | undefined {
  if (unfit(proposed.product_name)) return "proposed.product_name";
  if (unfit(proposed.brand)) return "proposed.brand";
  if (unfit(proposed.grade)) return "proposed.grade";
  if (unfit(proposed.model)) return "proposed.model";
  if (unfit(proposed.pack.container)) return "proposed.pack.container";
  if (proposed.pack.count > COUNT_MAX) return "proposed.pack.count";
  const keys = new Set(proposed.specs.map((spec) => spec.key));
  if (keys.size !== proposed.specs.length) return "proposed.specs";
  if (proposed.specs.some((spec) => unfit(spec.label) || unfit(spec.value))) return "proposed.specs";
  const facts = factsOf(proposed);
  const label = variantLabel(facts);
  if (holdsPhoneNumber(label) || label.length > CATALOG_TEXT_MAX || equivalenceKey(facts).length > CATALOG_TEXT_MAX) {
    return "proposed";
  }
  return undefined;
}

export interface ProposalRow {
  id: string;
  merchant_id: string;
  business_name: string;
  branch_id: string;
  branch_name: string;
  zone_id: string;
  zone_name: string;
  category_id: string;
  product_name: string;
  brand: string | null;
  grade: string | null;
  pack_count: number;
  pack_container: string | null;
  size_value: string | null;
  size_unit: PackSize["unit"] | null;
  specs: Spec[];
  equivalence_key: string;
  note: string | null;
  status: string;
  variant_id: string | null;
  variant_label: string | null;
  reason: string | null;
  decided_by: string | null;
  decider_name: string | null;
  created_us: string;
  decided_us: string | null;
  // Since slice 2d (db/migrations/0020).
  version: number;
  condition: Condition;
  model: string | null;
  gtin: string | null;
  attributes: ValueInput[] | null;
  /** The schema version its attributes follow, with its attributes, to label them. */
  schema_attributes: Attribute[] | null;
  proposer_id: string;
  consented_us: string | null;
  as_described: boolean | null;
  registration: RegistrationOutcome | null;
  branch_product_id: string | null;
  /** Its current equivalence key: the latest answer's corrected description's, else its own. */
  current_key: string;
}

/** What an approval or a match did at the branch (db/migrations/0020 `catalog_proposal.registration`). */
export type RegistrationOutcome =
  "registered" | "no_consent" | "not_as_described" | "condition_not_allowed" | "not_authorized";

/**
 * The proposals that `rest` selects: a fragment that goes after `WHERE`, the condition then any
 * `ORDER BY` and `LIMIT`, on the proposal `p`.
 */
export async function proposalRows(tx: postgres.TransactionSql, rest: postgres.PendingQuery<postgres.Row[]>) {
  return tx<ProposalRow[]>`
    SELECT p.id, p.merchant_id, m.business_name, p.branch_id, b.name AS branch_name, z.id AS zone_id,
           z.name AS zone_name, p.category_id, p.product_name, p.brand, p.grade, p.pack_count, p.pack_container,
           p.size_value::text AS size_value, p.size_unit, p.specs, p.equivalence_key, p.note, p.status,
           p.variant_id, v.label AS variant_label, p.reason, p.decided_by, u.display_name AS decider_name,
           (EXTRACT(EPOCH FROM p.created_at) * 1000000)::int8::text AS created_us,
           (EXTRACT(EPOCH FROM p.decided_at) * 1000000)::int8::text AS decided_us,
           p.version, p.condition, p.model, p.gtin, p.attributes, s.attributes AS schema_attributes, p.proposer_id,
           (EXTRACT(EPOCH FROM p.consented_at) * 1000000)::int8::text AS consented_us,
           p.as_described, p.registration, p.branch_product_id,
           COALESCE((SELECT x.equivalence_key FROM app.catalog_proposal_exchange x
                     WHERE x.proposal_id = p.id AND x.equivalence_key IS NOT NULL
                     ORDER BY x.proposal_version DESC LIMIT 1), p.equivalence_key) AS current_key
    FROM app.catalog_proposal p
    JOIN app.merchant m ON m.id = p.merchant_id
    JOIN app.branch b ON b.id = p.branch_id
    JOIN app.zone z ON z.id = b.zone_id
    LEFT JOIN app.variant v ON v.id = p.variant_id
    LEFT JOIN app.app_user u ON u.id = p.decided_by
    LEFT JOIN app.category_schema s ON s.category_id = p.category_id AND s.number = p.schema_version
    WHERE ${rest}
  `;
}

/** A Studio request or a shop's answer, as the database keeps it, with what labels a corrected description's attributes. */
export interface ExchangeRow {
  proposal_id: string;
  kind: "request" | "answer";
  message: string;
  reason: string | null;
  author_id: string;
  author_name: string | null;
  product_name: string | null;
  brand: string | null;
  grade: string | null;
  model: string | null;
  gtin: string | null;
  pack_count: number | null;
  pack_container: string | null;
  size_value: string | null;
  size_unit: PackSize["unit"] | null;
  specs: Spec[] | null;
  attributes: ValueInput[] | null;
  schema_attributes: Attribute[] | null;
  category_id: string;
  at_us: string;
}

/** Each proposal's exchanges, oldest first. */
export async function proposalExchanges(
  tx: postgres.TransactionSql,
  proposalIds: readonly string[],
): Promise<Map<string, ExchangeRow[]>> {
  const exchanges = new Map<string, ExchangeRow[]>(proposalIds.map((id) => [id, []]));
  if (proposalIds.length === 0) return exchanges;
  const rows = await tx<ExchangeRow[]>`
    SELECT x.proposal_id, x.kind, x.message, x.reason, x.author_id, u.display_name AS author_name, x.product_name,
           x.brand, x.grade, x.model, x.gtin, x.pack_count, x.pack_container, x.size_value::text AS size_value,
           x.size_unit, x.specs, x.attributes, s.attributes AS schema_attributes, p.category_id,
           (EXTRACT(EPOCH FROM x.at) * 1000000)::int8::text AS at_us
    FROM app.catalog_proposal_exchange x
    JOIN app.catalog_proposal p ON p.id = x.proposal_id
    LEFT JOIN app.app_user u ON u.id = x.author_id
    LEFT JOIN app.category_schema s ON s.category_id = p.category_id AND s.number = x.schema_version
    WHERE x.proposal_id = ANY(${[...proposalIds]})
    ORDER BY x.proposal_id, x.proposal_version
  `;
  for (const row of rows) exchanges.get(row.proposal_id)?.push(row);
  return exchanges;
}

/** The product described, as the contract's ProposedVariant, from a proposal's or a corrected answer's columns. */
function describedOf(row: {
  category_id: string;
  product_name: string;
  brand: string | null;
  grade: string | null;
  model: string | null;
  gtin: string | null;
  pack_count: number;
  pack_container: string | null;
  size_value: string | null;
  size_unit: PackSize["unit"] | null;
  specs: Spec[];
  attributes: ValueInput[] | null;
  schema_attributes: Attribute[] | null;
}): Record<string, unknown> {
  return {
    category_id: row.category_id,
    product_name: row.product_name,
    ...(row.brand === null ? {} : { brand: row.brand }),
    ...(row.grade === null ? {} : { grade: row.grade }),
    ...(row.model === null ? {} : { model: row.model }),
    ...(row.gtin === null ? {} : { gtin: row.gtin }),
    pack: packOf(row),
    specs: row.specs.map((spec) => ({ key: spec.key, label: spec.label, value: spec.value })),
    ...(row.attributes === null || row.schema_attributes === null
      ? {}
      : { attributes: valuesOf(row.attributes, row.schema_attributes) }),
  };
}

/** A corrected description an answer carries, or null for an answer without one, or a request. */
export function correctedOf(row: ExchangeRow): Record<string, unknown> | null {
  if (row.product_name === null || row.pack_count === null || row.specs === null) return null;
  return describedOf({ ...row, product_name: row.product_name, pack_count: row.pack_count, specs: row.specs });
}

/** The product as the shop's latest answer corrected it, or null without a correction. */
export function currentOf(exchanges: readonly ExchangeRow[]): Record<string, unknown> | null {
  for (const exchange of [...exchanges].reverse()) {
    const corrected = correctedOf(exchange);
    if (corrected !== null) return corrected;
  }
  return null;
}

/** What an approval or a match did (the contract's CatalogProposalRegistration), or null for none. */
export function registrationOf(row: ProposalRow): Record<string, unknown> | null {
  if (row.registration === null) return null;
  return row.registration === "registered"
    ? { outcome: "registered", branch_product_id: row.branch_product_id }
    : { outcome: "not_registered", reason: row.registration };
}

/** Each proposal's photos, in their order, without their URLs (signed after the transaction). */
export async function proposalPhotos(
  tx: postgres.TransactionSql,
  proposalIds: readonly string[],
): Promise<Map<string, PhotoFacts[]>> {
  const photos = new Map<string, PhotoFacts[]>(proposalIds.map((id) => [id, []]));
  if (proposalIds.length === 0) return photos;
  const rows = await tx<{ proposal_id: string; id: string; width: number; height: number }[]>`
    SELECT c.proposal_id, c.upload_id AS id, u.width, u.height
    FROM app.catalog_proposal_photo c JOIN app.upload u ON u.id = c.upload_id
    WHERE c.proposal_id = ANY(${[...proposalIds]})
    ORDER BY c.proposal_id, c.position
  `;
  for (const row of rows) photos.get(row.proposal_id)?.push({ id: row.id, width: row.width, height: row.height });
  return photos;
}

/** The proposal as its shop wrote it (the contract's ProposedVariant). */
export function proposedOf(row: ProposalRow): Record<string, unknown> {
  return describedOf(row);
}

export function branchRefOf(row: ProposalRow): Record<string, unknown> {
  return {
    id: row.branch_id,
    merchant_id: row.merchant_id,
    name: row.branch_name,
    zone: { id: row.zone_id, name: row.zone_name },
  };
}

/**
 * A proposal as its shop reads it (the contract's CatalogProposal): Studio's reason only with a
 * rejection, since an accept's or a match's is Studio's own note; never the note to Studio. Studio's
 * requests by what the shop reads, never who sent them or Studio's own note; the shop's answers with
 * their corrections; whether the approval registered it, and why not.
 */
export function proposalOf(
  row: ProposalRow,
  photos: readonly PhotoFacts[],
  exchanges: readonly ExchangeRow[],
): Record<string, unknown> {
  const decided = fromMicros(row.decided_us);
  const consented = fromMicros(row.consented_us);
  const current = currentOf(exchanges);
  const registration = registrationOf(row);
  return {
    id: row.id,
    branch: branchRefOf(row),
    proposed: proposedOf(row),
    photos: photos.map((photo) => ({ ...photo })),
    status: row.status,
    ...(row.variant_id === null ? {} : { variant: { id: row.variant_id, label: row.variant_label } }),
    ...(row.status === "rejected" && row.reason !== null ? { reason: row.reason } : {}),
    created_at: contractInstant(fromMicros(row.created_us) ?? 0n),
    ...(decided === null ? {} : { decided_at: contractInstant(decided) }),
    version: row.version,
    condition: row.condition,
    ...(consented === null ? {} : { consented_at: contractInstant(consented) }),
    exchanges: exchanges.map((exchange) => {
      const corrected = correctedOf(exchange);
      return {
        kind: exchange.kind,
        message: exchange.message,
        ...(corrected === null ? {} : { corrected }),
        at: contractInstant(fromMicros(exchange.at_us) ?? 0n),
      };
    }),
    ...(current === null ? {} : { current }),
    ...(registration === null ? {} : { registration }),
  };
}

/** `runCommand`'s finish, or a read's last step, for an answer with photos: their URLs signed. */
export function finishPhotos(deps: Pick<Deps, "storage">, lists: (answer: Record<string, unknown>) => unknown[]) {
  return async (answer: Readonly<Record<string, unknown>>): Promise<Record<string, unknown>> => {
    const out = structuredClone(answer) as Record<string, unknown>;
    await signPhotos(
      deps,
      lists(out).flatMap((list) => photoList(list)),
    );
    return out;
  };
}

const PHOTOS: Refused = { refusal: "NOT_FOUND", facts: { param: "photo_upload_ids" } };
const NOT_READY: Refused = { refusal: "MEDIA_NOT_READY", facts: { param: "photo_upload_ids" } };

/**
 * Whether `ids` can be a new proposal's photos, read after the uploads' lock (`lockUploads`), in a
 * statement of its own, so it sees an attachment committed while the command waited: each the
 * caller's own `catalog_photo` upload of the merchant, attached nowhere (`app.upload_in_use`), not
 * discarded, that `decide` still lets the caller make (ADR-010); anything else NOT_FOUND (T7), and one
 * not ready MEDIA_NOT_READY.
 */
export async function photosRefused(
  tx: postgres.TransactionSql,
  photos: { ids: readonly string[]; merchantId: string; person: Person; now: ServerNow },
): Promise<Refused | undefined> {
  if (photos.ids.length === 0) return undefined;
  const may = decide(
    photos.person,
    { action: "upload.create", merchantId: photos.merchantId, purpose: "catalog_photo" },
    photos.now,
  );
  if (!may.allowed) return PHOTOS;
  const rows = await tx<
    { id: string; merchant_id: string; uploader_id: string; purpose: string; status: string; in_use: boolean }[]
  >`
    SELECT u.id, u.merchant_id, u.uploader_id, u.purpose, u.status, app.upload_in_use(u.id) AS in_use
    FROM app.upload u WHERE u.id = ANY(${[...photos.ids]})
  `;
  const usable = rows.filter(
    (row) =>
      row.merchant_id === photos.merchantId &&
      row.uploader_id === photos.person.userId &&
      row.purpose === "catalog_photo" &&
      row.status !== "discarded" &&
      !row.in_use,
  );
  if (usable.length !== photos.ids.length) return PHOTOS;
  if (usable.some((row) => row.status !== "ready")) return NOT_READY;
  return undefined;
}

/** Whether the category is offered now (listCategories; app.category_offered). */
export async function offeredCategory(tx: postgres.TransactionSql, categoryId: string): Promise<boolean> {
  const [row] = await tx`
    SELECT 1 WHERE app.category_offered(${categoryId})
  `;
  return row !== undefined;
}

/** The policy on proposing from the request's branch, at the clock sampled now (after any lock). */
async function mayPropose(
  deps: Deps,
  tx: postgres.TransactionSql,
  request: FastifyRequest,
  branchId: string,
): Promise<{ readonly person: Person; readonly now: ServerNow; readonly merchantId: string } | Refused> {
  const facts = await branchFacts(tx, branchId);
  if (facts === null) return { refusal: "NOT_FOUND" };
  const who = await allowed(deps, tx, request, { action: "catalog.propose", branch: facts });
  return "refusal" in who ? who : { ...who, merchantId: facts.merchantId };
}

const proposalPhotoLists = (answer: Record<string, unknown>) => [answer["photos"]];

/**
 * The attributes a proposal or an answer states, checked against its category's latest published
 * schema version as a draft's are (`attributesFit`): that version's number, or null when it states
 * none, or the refusal naming `proposed.attributes` (a category with no published schema has no
 * attribute to state).
 */
export async function statedAttributes(
  tx: postgres.TransactionSql,
  proposed: Proposed,
): Promise<{ schemaVersion: number | null } | Refused> {
  if (proposed.attributes === undefined) return { schemaVersion: null };
  const schema = await latestSchema(tx, proposed.category_id);
  if (schema === null || !attributesFit(proposed.attributes, schema.attributes)) {
    return { refusal: "INVALID_REQUEST", facts: { param: "proposed.attributes" } };
  }
  return { schemaVersion: schema.number };
}

/** The attributes as the database keeps them: type, key and value, in the order sent. */
export function attributesJson(values: readonly ValueInput[]): { type: string; key: string; value: unknown }[] {
  return values.map((value) => ({ type: value.type, key: value.key, value: value.value }));
}

/**
 * Proposes a missing product from a branch (proposeVariant; M07), as one command (T54): the
 * receipt; the uploads' lock; the clock and the policy; the proposal's text, its category, its
 * attributes and its photos; then the proposal, waiting for Studio (S02), in its condition (new when
 * it names none), with the shop's consent to its registration on approval when given (cat §6.2;
 * FQ54), recorded at the proposal's own time. Pending, it grants nothing (T65).
 */
export async function proposeVariant(deps: Deps, request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const body = request.body as ProposalBody;
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    // The policy first, so a caller who can't see the branch learns nothing from the header (T7).
    const who = await deps.sql.begin((tx) => mayPropose(deps, tx, request, body.branch_id));
    if ("refusal" in who) return problem(reply, who.refusal, who.facts);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const actor = request.authenticated?.actor;
  const receipt = {
    callerId: actor?.kind === "person" ? actor.userId : "",
    operationId: "proposeVariant",
    key,
    hash: requestHash(request.method, request.url, body),
    // The request's own branch, as the first time: with the same body, the kept proposal's; a caller
    // who has lost it since gets the refusal, never the answer (T7).
    mayReplay: async (tx: postgres.TransactionSql): Promise<Refusing> => {
      const who = await mayPropose(deps, tx, request, body.branch_id);
      return "refusal" in who ? who : undefined;
    },
  };
  const ids = body.photo_upload_ids ?? [];
  return runCommand(
    deps,
    reply,
    receipt,
    async (tx): Promise<Outcome> => {
      const facts = await branchFacts(tx, body.branch_id);
      if (facts !== null) await lockUploads(tx, facts.merchantId, ids);
      const who = await mayPropose(deps, tx, request, body.branch_id);
      if ("refusal" in who) return who;
      const fault = proposalFault(body.proposed);
      if (fault !== undefined) return { refusal: "INVALID_REQUEST", facts: { param: fault } };
      if (!(await offeredCategory(tx, body.proposed.category_id))) {
        return { refusal: "NOT_FOUND", facts: { param: "proposed.category_id" } };
      }
      const stated = await statedAttributes(tx, body.proposed);
      if ("refusal" in stated) return stated;
      const refused = await photosRefused(tx, { ids, merchantId: who.merchantId, person: who.person, now: who.now });
      if (refused !== undefined) return refused;
      const proposalId = newId("cpr");
      const proposed = body.proposed;
      const size = proposed.pack.size;
      const at = pgInstant(who.now.epochMicroseconds);
      await tx`
        INSERT INTO app.catalog_proposal (id, merchant_id, branch_id, proposer_id, category_id, product_name, brand,
                                          grade, pack_count, pack_container, size_value, size_unit, specs,
                                          equivalence_key, note, request_id, created_at, status, version, condition,
                                          model, gtin, attributes, schema_version, consented_at)
        VALUES (${proposalId}, ${who.merchantId}, ${body.branch_id}, ${who.person.userId}, ${proposed.category_id},
                ${proposed.product_name}, ${proposed.brand ?? null}, ${proposed.grade ?? null}, ${proposed.pack.count},
                ${proposed.pack.container ?? null}, ${size === undefined ? null : String(size.value)}::numeric,
                ${size?.unit ?? null}, ${tx.json(proposed.specs.map((spec) => ({ key: spec.key, label: spec.label, value: spec.value })))},
                ${equivalenceKey(factsOf(proposed))}, ${body.note ?? null}, ${request.id}, ${at}, 'submitted', 1,
                ${body.condition ?? "new"}, ${proposed.model ?? null}, ${proposed.gtin ?? null},
                ${proposed.attributes === undefined ? null : tx.json(attributesJson(proposed.attributes))},
                ${stated.schemaVersion}, ${body.register_if_approved === true ? at : null})
      `;
      for (const [position, uploadId] of ids.entries()) {
        await tx`
          INSERT INTO app.catalog_proposal_photo (upload_id, merchant_id, proposal_id, position)
          VALUES (${uploadId}, ${who.merchantId}, ${proposalId}, ${position})
        `;
      }
      const [row] = await proposalRows(tx, tx`p.id = ${proposalId}`);
      if (row === undefined) throw new Error("catalog: a proposal went missing in its own transaction");
      const photos = (await proposalPhotos(tx, [proposalId])).get(proposalId) ?? [];
      return {
        ok: {
          status: 201,
          audience: "branch",
          schema: "CatalogProposal",
          value: proposalOf(row, photos, []),
          now: who.now,
        },
      };
    },
    finishPhotos(deps, proposalPhotoLists),
  );
}

const PROPOSAL_CURSOR = ID;

/**
 * The merchant's proposals from the branches the caller can read (listCatalogProposals; M07: track
 * review): `decide`'s `branch.read` at each, so the owner sees every branch's and the other staff
 * their own branch's; one branch's when `branch_id` names one the caller reads (Mes produits' pending
 * cards, cat §5.1), else NOT_FOUND (T7); one status's when asked. Newest first, each tie by id; the
 * cursor is the last proposal's id. A merchant the caller reads no branch of answers NOT_FOUND (T7).
 */
export async function listCatalogProposals(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { merchant_id: merchantId } = request.params as { merchant_id: string };
  const query = request.query as { branch_id?: string; status?: string; cursor?: string; limit?: number };
  const limit = query.limit ?? 20;
  const status = query.status ?? null;
  const answer = await deps.sql.begin(async (tx) => {
    const who = await allowed(deps, tx, request, { action: "app.call" });
    if ("refusal" in who) return who;
    const branches = await tx<{ id: string }[]>`SELECT id FROM app.branch WHERE merchant_id = ${merchantId}`;
    const readable = branches
      .map((branch) => branch.id)
      .filter((id) => decide(who.person, { action: "branch.read", branch: { id, merchantId } }, who.now).allowed);
    if (readable.length === 0) return { refusal: "NOT_FOUND" as const };
    // A branch the caller doesn't read answers as a merchant they read nothing of (T7).
    if (query.branch_id !== undefined && !readable.includes(query.branch_id)) return { refusal: "NOT_FOUND" as const };
    const shownBranches = query.branch_id === undefined ? readable : [query.branch_id];
    let after: { createdUs: string; id: string } | null = null;
    if (query.cursor !== undefined) {
      if (!PROPOSAL_CURSOR.test(query.cursor)) return { invalid: "cursor" };
      const [from] = await tx<{ created_us: string }[]>`
        SELECT (EXTRACT(EPOCH FROM created_at) * 1000000)::int8::text AS created_us
        FROM app.catalog_proposal WHERE id = ${query.cursor} AND branch_id = ANY(${shownBranches})
      `;
      if (!from) return { invalid: "cursor" };
      after = { createdUs: from.created_us, id: query.cursor };
    }
    const rows = await proposalRows(
      tx,
      tx`p.merchant_id = ${merchantId} AND p.branch_id = ANY(${shownBranches})
         AND (${status}::text IS NULL OR p.status = ${status})
         AND (${after === null}
              OR ((EXTRACT(EPOCH FROM p.created_at) * 1000000)::int8, p.id)
                 < (${after?.createdUs ?? "0"}::int8, ${after?.id ?? ""}::text))
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT ${limit + 1}`,
    );
    const shown = rows.slice(0, limit);
    const photos = await proposalPhotos(
      tx,
      shown.map((row) => row.id),
    );
    const exchanges = await proposalExchanges(
      tx,
      shown.map((row) => row.id),
    );
    return {
      page: {
        items: shown.map((row) => proposalOf(row, photos.get(row.id) ?? [], exchanges.get(row.id) ?? [])),
        ...(rows.length > limit && shown.length > 0 ? { next_cursor: shown[shown.length - 1]?.id } : {}),
      },
    };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal, answer.facts);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  const page = await finishPhotos(deps, (out) =>
    (Array.isArray(out["items"]) ? out["items"] : []).map((item) => (item as Record<string, unknown>)["photos"]),
  )(answer.page);
  return send(reply, 200, "branch", "CatalogProposalPage", page);
}
