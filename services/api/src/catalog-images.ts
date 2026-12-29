// The catalog's photo library, as Studio manages it (the contract's createStudioCatalogUpload,
// listStudioCatalogImages, getStudioCatalogImage, createCatalogImageReadUrl, decideCatalogImage and
// revokeCatalogImage; cat §4.1 to §4.3; S02 / Photothèque; ADR-046, ADR-054; T1, T6, T7, T9, T14,
// T15, T24, T54, T55, T64, T71; docs/plans/stage-2-catalog-photos.md section 3).
//
// An image is an upload of purpose `catalog_image` (Stage 1's path: a pending object Studio puts at a
// URL the API signed, checked and stripped by the worker, ./upload-check.ts) and its record in
// `app.catalog_image` (db/migrations/0017). Its state is read from the two, never stored twice
// (`stateOf`). Nothing of it is public until Studio approves it, and then only its four squares,
// once the worker has made them (./catalog-image-jobs.ts); the original stays private, read by the
// admin through a URL signed for minutes. Only Studio's admin calls these (`decide`'s `studio.call`).
//
// Locks (ADR-054, after T24's catalog entry, version and category): an approval of an exact image
// takes its variant's entry `FOR SHARE`, then the image `FOR NO KEY UPDATE`; a revocation takes the
// image and its replacement in code-point order, the replacement `FOR SHARE`. A save or publication of
// an entry reads its images without a lock (./catalog-entries.ts, ./catalog-publish.ts), and the
// database's trigger takes them `FOR SHARE`, in code-point order, after the version's write, so a revocation committed
// meanwhile refuses the write. The revocation itself writes no version (T64): every read resolves a
// version's images as it reads them (`app.images_shown`), so an entry shows the replacement, its other
// images or the labelled placeholder from the revocation's commit.
//
// A version names one to five images, in the order buyers see them, the first the main one (ADR-084;
// db/migrations/0103).

import type { FastifyReply, FastifyRequest } from "fastify";
import type postgres from "postgres";
import { problem } from "./answers.ts";
import {
  audit,
  idempotencyKey,
  ifMatch,
  outbox,
  requestHash,
  runCommand,
  runPrepared,
  type Outcome,
  type Prepared,
  type Refusing,
} from "./command.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { jobDue } from "./jobs.ts";
import { send } from "./respond.ts";
import { derivativePath, PRIVATE_BUCKET, PRIVATE_CACHE_CONTROL, PUBLIC_BUCKET } from "./storage/buckets.ts";
import { StorageFault, type StorageAdapter } from "./storage/supabase.ts";
import { studioActor } from "./studio-verification.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";
import { checkedPath, pendingPath, URL_LIFE_US } from "./uploads.ts";

type Sql = postgres.Sql | postgres.TransactionSql;
type Tx = postgres.TransactionSql;

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

/** How long the original's read URL works: five minutes, as a document's (T14). */
export const IMAGE_URL_SECONDS = 300;
/** Taken off the answer's `expires_at`, for the clocks between the database and Storage. */
export const IMAGE_URL_MARGIN_SECONDS = 30;

/** The contract's CatalogImageState. */
export type ImageState = "uploading" | "checking" | "to_review" | "refused" | "approved" | "rejected" | "revoked";

type Decision = "approved" | "rejected" | "revoked";
type ImageKind = "exact" | "representative";

/** An entry as StudioCatalogEntryRef names it: its id, kind and current title. */
interface EntryRef {
  readonly id: string;
  readonly kind: "family" | "variant";
  readonly title: string;
}

interface ImageRow {
  readonly id: string;
  readonly upload_id: string;
  readonly status: "pending" | "processing" | "ready" | "rejected" | "discarded";
  readonly content_type: "image/jpeg" | "image/png" | "image/webp";
  readonly width: number | null;
  readonly height: number | null;
  readonly checksum: string | null;
  readonly rejection: "type" | "size" | "dimensions" | "unreadable" | null;
  readonly decision: Decision | null;
  readonly kind: ImageKind | null;
  readonly exact_for: EntryRef | null;
  readonly rights_basis: "owned" | "licensed" | "permission" | null;
  readonly source: string | null;
  readonly alt_text: string | null;
  readonly reason: string | null;
  readonly derivatives: number;
  readonly sides: number[];
  readonly used_by: EntryRef[];
  readonly uploaded_by: string;
  readonly uploaded_name: string | null;
  readonly decided_by: string | null;
  readonly decided_name: string | null;
  readonly created_us: string;
  readonly decided_us: string | null;
  readonly version: number;
}

/** An entry's current title: its draft's, else its latest published version's, else its last one's. */
const titleOf = (sql: Sql, entry: postgres.PendingQuery<postgres.Row[]>) => sql`
  (SELECT t.title FROM app.catalog_version t WHERE t.entry_id = ${entry}
   ORDER BY t.state = 'draft' DESC, t.state = 'published' DESC, t.number DESC LIMIT 1)`;

/**
 * The entries whose draft or latest published version shows image `image` (a column) now, as its main
 * one or after it (ADR-084), archived ones included (their card stays readable): those naming it, or
 * naming an image whose revocation named it as replacement, in turn (`app.images_shown`). None for an
 * image not approved. The versions are found by the image first, each way by its own index.
 */
const shownBy = (sql: Sql, image: postgres.PendingQuery<postgres.Row[]>) => sql`
  WITH RECURSIVE named (id) AS (
    SELECT ${image}::text
    UNION
    SELECT r.id::text FROM app.catalog_image r JOIN named ON r.replacement_id = named.id
    WHERE r.decision = 'revoked'
  )
  SELECT e.id, e.kind, ${titleOf(sql, sql`e.id`)} AS title
  FROM app.catalog_entry e
  WHERE e.id IN (
    SELECT v.entry_id
    FROM (SELECT w.entry_id, w.number FROM named JOIN app.catalog_version w ON w.image_id = named.id
          UNION
          SELECT w.entry_id, w.number FROM named
          JOIN app.catalog_version w ON w.more_image_ids OPERATOR(pg_catalog.@>) ARRAY[named.id]) naming
    JOIN app.catalog_version v ON v.entry_id = naming.entry_id AND v.number = naming.number
    WHERE (v.state = 'draft'
           OR v.number = (SELECT max(p.number) FROM app.catalog_version p
                          WHERE p.entry_id = v.entry_id AND p.state = 'published'))
      AND ${image} = ANY (app.images_shown(v.image_id, v.more_image_ids, v.entry_id)))`;

/** The images as Studio reads them, with `where` on `i` (the image) and `u` (its upload). */
const imageRows = (
  sql: Sql,
  where: postgres.PendingQuery<postgres.Row[]>,
  order: postgres.PendingQuery<postgres.Row[]>,
) =>
  sql<ImageRow[]>`
    SELECT i.id, i.upload_id, u.status, u.content_type, u.width, u.height, u.checksum, u.rejection,
           i.decision, i.kind, i.rights_basis, i.source, i.alt_text, i.reason, i.derivatives, i.sides,
           i.uploaded_by, uu.display_name AS uploaded_name, i.decided_by, du.display_name AS decided_name,
           i.version,
           (EXTRACT(EPOCH FROM i.created_at) * 1000000)::int8::text AS created_us,
           (EXTRACT(EPOCH FROM i.decided_at) * 1000000)::int8::text AS decided_us,
           (SELECT pg_catalog.jsonb_build_object('id', x.id, 'kind', x.kind, 'title', ${titleOf(sql, sql`x.id`)})
            FROM app.catalog_entry x WHERE x.id = i.exact_for) AS exact_for,
           COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', s.id, 'kind', s.kind,
                                                                               'title', s.title)
                                                 ORDER BY s.title COLLATE app.fr, s.id COLLATE "C")
                     FROM (${shownBy(sql, sql`i.id`)}) s), '[]'::jsonb) AS used_by
    FROM app.catalog_image i
    JOIN app.upload u ON u.id = i.upload_id
    LEFT JOIN app.app_user uu ON uu.id = i.uploaded_by
    LEFT JOIN app.app_user du ON du.id = i.decided_by
    WHERE ${where}
    ${order}`;

/** The SQL of an image's state, as `stateOf` reads it: for a filter. */
const stateSql = (sql: Sql) => sql`
  CASE WHEN i.decision IS NOT NULL THEN i.decision
       WHEN u.status = 'pending' THEN 'uploading'
       WHEN u.status = 'processing' THEN 'checking'
       WHEN u.status = 'ready' THEN 'to_review'
       WHEN u.status = 'rejected' THEN 'refused' END`;

/** An image's state (the contract's CatalogImageState), from its upload and Studio's decision. */
export function stateOf(row: Pick<ImageRow, "status" | "decision">): ImageState {
  if (row.decision !== null) return row.decision;
  switch (row.status) {
    case "pending":
      return "uploading";
    case "processing":
      return "checking";
    case "ready":
      return "to_review";
    case "rejected":
      return "refused";
    case "discarded":
      // A library original is always in use (app.upload_in_use): retention never discards one.
      throw new Error("catalog-images: a library image's upload was discarded");
  }
}

/** The contract's CatalogImageSize list: an image's public squares, smallest first, on the storage host. */
export function sizesOf(
  storage: Pick<StorageAdapter, "publicUrl">,
  image: { readonly id: string; readonly derivatives: number; readonly sides: readonly number[] },
): { width: number; url: string }[] {
  return [...image.sides]
    .sort((a, b) => a - b)
    .map((side) => ({
      width: side,
      url: storage.publicUrl(PUBLIC_BUCKET.id, derivativePath(image.id, image.derivatives, side)),
    }));
}

/**
 * An image a version shows, as `app.images_shown` resolved it (./catalog-entries.ts); its squares are made once
 * `derivatives` isn't 0.
 */
export interface ShownImage {
  readonly id: string;
  readonly kind: ImageKind;
  readonly alt_text: string;
  /** Its checked original's own pixels, upright (./media/check.ts). */
  readonly width: number | null;
  readonly height: number | null;
  readonly derivatives: number;
  readonly sides: number[];
}

/**
 * The SQL of the images a version `v` shows now, in Studio's order, as JSON (`ShownImage[]`): each one it names, or the
 * replacement its revocation named, followed (`app.images_shown`), approved and fitting the version's entry
 * (representative, or exact for it). Never a rejected or revoked image, whose squares the worker withdraws. One whose
 * squares aren't made yet is among them, for Studio; what a buyer reads goes through `readyImages` or `mainImage`.
 */
export const shownImagesSql = (sql: Sql) => sql`
  (SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', t.id, 'kind', t.kind, 'alt_text', t.alt_text,
                                                                      'width', u.width, 'height', u.height,
                                                                      'derivatives', t.derivatives, 'sides', t.sides)
                                        ORDER BY shown.place), '[]'::jsonb)
   FROM pg_catalog.unnest(app.images_shown(v.image_id, v.more_image_ids, v.entry_id)) WITH ORDINALITY AS shown (id, place)
   JOIN app.catalog_image t ON t.id = shown.id
   JOIN app.upload u ON u.id = t.upload_id)`;

/** What `shownImagesSql` answered for a version. */
interface Showing {
  readonly shown_images: readonly ShownImage[];
}

/** The images a buyer sees of a version, in order: those whose squares are made (ADR-084). */
export const readyImages = (version: Showing): ShownImage[] =>
  version.shown_images.filter((image) => image.derivatives > 0);

/** The one image a card, a list or a plan shows of a version: the first a buyer sees, or null for the placeholder. */
export const mainImage = (version: Showing): ShownImage | null => readyImages(version)[0] ?? null;

/**
 * The contract's CatalogImage for a public card, from the image a version shows: with the photograph's own shape, so a
 * card can draw the picture without the white its squares have around it (./media/squares.ts).
 */
export function catalogImageOf(storage: Pick<StorageAdapter, "publicUrl">, shown: ShownImage): Record<string, unknown> {
  return {
    id: shown.id,
    kind: shown.kind,
    alt_text: shown.alt_text,
    ...(shown.width === null || shown.height === null ? {} : { width: shown.width, height: shown.height }),
    sizes: sizesOf(storage, shown),
  };
}

const instant = (us: string | null): string => contractInstant(fromMicros(us) ?? 0n);

/** The contract's Operator. */
const operator = (userId: string, name: string | null) => ({
  user_id: userId,
  ...(name === null ? {} : { display_name: name }),
});

/** The contract's StudioCatalogImage. Never a URL to the original: that's createCatalogImageReadUrl's. */
function studioImageOf(deps: Deps, row: ImageRow): Record<string, unknown> {
  const state = stateOf(row);
  return {
    id: row.id,
    state,
    content_type: row.content_type,
    ...(row.width === null ? {} : { width: row.width }),
    ...(row.height === null ? {} : { height: row.height }),
    ...(row.checksum === null ? {} : { checksum: row.checksum }),
    ...(state === "refused" && row.rejection !== null ? { refusal: row.rejection } : {}),
    ...(row.kind === null ? {} : { kind: row.kind }),
    ...(row.exact_for === null ? {} : { exact_for: row.exact_for }),
    ...(row.rights_basis === null ? {} : { rights_basis: row.rights_basis }),
    ...(row.source === null ? {} : { source: row.source }),
    ...(row.alt_text === null ? {} : { alt_text: row.alt_text }),
    ...(state === "approved" && row.derivatives > 0 ? { sizes: sizesOf(deps.storage, row) } : {}),
    used_by: row.used_by,
    ...(row.reason === null ? {} : { reason: row.reason }),
    uploaded_by: operator(row.uploaded_by, row.uploaded_name),
    uploaded_at: instant(row.created_us),
    ...(row.decided_by === null ? {} : { decided_by: operator(row.decided_by, row.decided_name) }),
    ...(row.decided_us === null ? {} : { decided_at: instant(row.decided_us) }),
    version: row.version,
  };
}

async function imageById(sql: Sql, id: string): Promise<ImageRow | undefined> {
  const [row] = await imageRows(sql, sql`i.id = ${id}`, sql``);
  return row;
}

async function readBack(deps: Deps, tx: Tx, id: string): Promise<Record<string, unknown>> {
  const row = await imageById(tx, id);
  if (row === undefined) throw new Error("catalog-images: an image written in this transaction can't be read back");
  return studioImageOf(deps, row);
}

/** A receipt's caller: the Studio session's account (the route's onRequest let only one through). */
function callerOf(request: FastifyRequest): string {
  const actor = request.authenticated?.actor;
  return actor?.kind === "studio" ? actor.userId : "";
}

/** The policy, then the image, so a guessed id learns nothing from a missing header (T7). */
async function refusalBefore(
  deps: Deps,
  request: FastifyRequest,
  operationId: string,
  imageId: string,
  tx: Tx,
): Promise<Refusing> {
  const actor = studioActor(request, operationId, await deps.clock.sample(tx));
  if ("refusal" in actor) return actor;
  const [found] = await tx`SELECT 1 FROM app.catalog_image WHERE id = ${imageId}`;
  return found === undefined ? { refusal: "NOT_FOUND" } : undefined;
}

// ---- The upload.

interface Ticket {
  readonly imageId: string;
  readonly uploadId: string;
  readonly contentType: string;
  readonly expiresUs: bigint;
  readonly now: ServerNow;
}

/**
 * A new library image and a signed URL for its file (createStudioCatalogUpload; S02 / Photothèque;
 * ADR-046): a prepared command, as createUpload's (./uploads.ts): the receipt; the policy, with the
 * clock; the upload (no merchant, purpose `catalog_image`), the image (undecided, version 1), the
 * worker's `upload.check` job and the audit event, committed before Storage signs the URL (T24). The
 * receipt keeps the two ids, never the URL: a replay while the file hasn't arrived signs a fresh URL
 * for the same object; once it has, STATE_CONFLICT.
 */
export async function createStudioCatalogUpload(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const body = request.body as { content_type: "image/jpeg" | "image/png" | "image/webp"; byte_size: number };
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin(async (tx) => {
      const actor = studioActor(request, "createStudioCatalogUpload", await deps.clock.sample(tx));
      return "refusal" in actor ? actor : undefined;
    });
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const callerId = callerOf(request);
  const receipt = {
    callerId,
    operationId: "createStudioCatalogUpload",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: async (tx: Tx): Promise<Refusing> => {
      const actor = studioActor(request, "createStudioCatalogUpload", await deps.clock.sample(tx));
      return "refusal" in actor ? actor : undefined;
    },
  };
  const result = await runPrepared<Ticket>(
    deps,
    receipt,
    async (tx): Promise<Prepared<Ticket>> => {
      const now = await deps.clock.sample(tx);
      const actor = studioActor(request, "createStudioCatalogUpload", now);
      if ("refusal" in actor) return actor;
      const uploadId = newId("upl");
      const imageId = newId("img");
      const at = pgInstant(now.epochMicroseconds);
      const expiresUs = now.epochMicroseconds + URL_LIFE_US;
      await tx`
        INSERT INTO app.upload (id, merchant_id, uploader_id, purpose, content_type, byte_size, status,
                                url_expires_at, created_at, updated_at)
        VALUES (${uploadId}, NULL, ${actor.userId}, 'catalog_image', ${body.content_type}, ${body.byte_size},
                'pending', ${pgInstant(expiresUs)}, ${at}, ${at})
      `;
      await tx`
        INSERT INTO app.catalog_image (id, upload_id, derivatives, sides, uploaded_by, version, created_at, updated_at)
        VALUES (${imageId}, ${uploadId}, 0, '{}', ${actor.userId}, 1, ${at}, ${at})
      `;
      await jobDue(tx, "upload.check", uploadId, newId("job"), now);
      await audit(tx, {
        actorId: actor.userId,
        action: "catalog_image.create",
        targetType: "catalog_image",
        targetId: imageId,
        reason: null,
        requestId: request.id,
        now,
      });
      return {
        prepared: {
          kept: { image_id: imageId, upload_id: uploadId },
          now,
          value: { imageId, uploadId, contentType: body.content_type, expiresUs, now },
        },
      };
    },
    async (tx, kept): Promise<Prepared<Ticket>> => {
      const imageId = typeof kept["image_id"] === "string" ? kept["image_id"] : "";
      const uploadId = typeof kept["upload_id"] === "string" ? kept["upload_id"] : "";
      const [row] = await tx<{ status: string; content_type: string; uploader_id: string; image_id: string | null }[]>`
        SELECT u.status, u.content_type, u.uploader_id,
               (SELECT i.id FROM app.catalog_image i WHERE i.upload_id = u.id) AS image_id
        FROM app.upload u WHERE u.id = ${uploadId} FOR UPDATE OF u
      `;
      // The receipt is the caller's own, and kept this image's ids when it was made.
      if (row?.uploader_id !== callerId || row.image_id !== imageId) {
        throw new Error("catalog-images: a receipt kept an image that isn't its caller's");
      }
      // Its file arrived: a new URL could only make a second object that nothing checks.
      if (row.status !== "pending") return { refusal: "STATE_CONFLICT" };
      const now = await deps.clock.sample(tx);
      const at = pgInstant(now.epochMicroseconds);
      const expiresUs = now.epochMicroseconds + URL_LIFE_US;
      await tx`UPDATE app.upload SET url_expires_at = ${pgInstant(expiresUs)}, updated_at = ${at} WHERE id = ${uploadId}`;
      await jobDue(tx, "upload.check", uploadId, newId("job"), now);
      return {
        prepared: {
          kept: { image_id: imageId, upload_id: uploadId },
          now,
          value: { imageId, uploadId, contentType: row.content_type, expiresUs, now },
        },
      };
    },
  );
  if ("refusal" in result) return problem(reply, result.refusal, result.facts);
  const ticket = result.value;
  // After the commit, with no lock held (T24).
  let url: string;
  try {
    url = await deps.storage.signUpload(PRIVATE_BUCKET.id, pendingPath(ticket.uploadId));
  } catch (error) {
    // The file is already there, put before the worker looked: its arrival, as the contract says.
    if (error instanceof StorageFault && error.kind === "exists") return problem(reply, "STATE_CONFLICT");
    throw error;
  }
  return send(reply, 201, "studio", "CatalogImageUpload", {
    image_id: ticket.imageId,
    upload: {
      upload_id: ticket.uploadId,
      upload_url: url,
      headers: [
        { name: "Content-Type", value: ticket.contentType },
        { name: "Cache-Control", value: PRIVATE_CACHE_CONTROL },
      ],
      expires_at: contractInstant(ticket.expiresUs),
      server_time: contractInstant(ticket.now.epochMicroseconds),
    },
  });
}

// ---- Reads.

interface ListQuery {
  readonly state?: ImageState;
  readonly cursor?: string;
  readonly limit?: number;
}

/**
 * The library (listStudioCatalogImages; S02 / Photothèque): by state when asked, newest first, then id
 * in code-point order. The cursor is the last image's id: its place is computed again.
 */
export async function listStudioCatalogImages(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const query = request.query as ListQuery;
  const limit = query.limit ?? 20;
  const answer = await deps.sql.begin(async (tx) => {
    const actor = studioActor(request, "listStudioCatalogImages", await deps.clock.sample(tx));
    if ("refusal" in actor) return actor;
    const after = query.cursor ?? null;
    if (after !== null) {
      if (!ID.test(after)) return { invalid: "cursor" as const };
      const [from] = await tx`SELECT 1 FROM app.catalog_image WHERE id = ${after}`;
      if (!from) return { invalid: "cursor" as const };
    }
    const state = query.state ?? null;
    const rows = await imageRows(
      tx,
      tx`(${state}::text IS NULL OR ${stateSql(tx)} = ${state})
         AND (${after}::text IS NULL
              OR (i.created_at, i.id COLLATE "C")
                 < ((SELECT c.created_at FROM app.catalog_image c WHERE c.id = ${after}), ${after}::text COLLATE "C"))`,
      tx`ORDER BY i.created_at DESC, i.id COLLATE "C" DESC LIMIT ${limit + 1}`,
    );
    return { rows };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  if ("invalid" in answer) return problem(reply, "INVALID_REQUEST", { param: answer.invalid });
  const shown = answer.rows.slice(0, limit);
  const last = answer.rows.length > limit ? shown.at(-1) : undefined;
  return send(reply, 200, "studio", "StudioCatalogImagePage", {
    items: shown.map((row) => studioImageOf(deps, row)),
    ...(last === undefined ? {} : { next_cursor: last.id }),
  });
}

/** One image (getStudioCatalogImage; S02 / Approbation d'une photo): its record, state and entries. */
export async function getStudioCatalogImage(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { image_id: imageId } = request.params as { image_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const actor = studioActor(request, "getStudioCatalogImage", await deps.clock.sample(tx));
    if ("refusal" in actor) return actor;
    const row = await imageById(tx, imageId);
    return row === undefined ? { refusal: "NOT_FOUND" as const } : { row };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  return send(reply, 200, "studio", "StudioCatalogImage", studioImageOf(deps, answer.row));
}

/**
 * A URL to the checked original, for the admin reviewing it (createCatalogImageReadUrl; T14): signed
 * for five minutes after the policy and the image's state, never cached (the answer's `no-store`).
 * The original is the worker's stripped copy, re-encoded, so it's shown inline. An image whose file
 * hasn't been checked, or was refused, has none: STATE_CONFLICT.
 */
export async function createCatalogImageReadUrl(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { image_id: imageId } = request.params as { image_id: string };
  const answer = await deps.sql.begin(async (tx) => {
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "createCatalogImageReadUrl", now);
    if ("refusal" in actor) return actor;
    const [row] = await tx<{ upload_id: string; status: ImageRow["status"] }[]>`
      SELECT i.upload_id, u.status FROM app.catalog_image i JOIN app.upload u ON u.id = i.upload_id
      WHERE i.id = ${imageId}
    `;
    if (!row) return { refusal: "NOT_FOUND" as const };
    if (row.status !== "ready") return { refusal: "STATE_CONFLICT" as const };
    return { uploadId: row.upload_id, now };
  });
  if ("refusal" in answer) return problem(reply, answer.refusal);
  const path = checkedPath(answer.uploadId);
  const signed = await deps.storage.signReads(PRIVATE_BUCKET.id, [path], IMAGE_URL_SECONDS);
  const url = signed.get(path);
  if (url === undefined) throw new Error("catalog-images: the original's read URL wasn't signed");
  const expires = answer.now.epochMicroseconds + BigInt(IMAGE_URL_SECONDS - IMAGE_URL_MARGIN_SECONDS) * 1_000_000n;
  return send(reply, 200, "studio", "ImageReadUrl", {
    url,
    expires_at: contractInstant(expires),
    server_time: contractInstant(answer.now.epochMicroseconds),
  });
}

// ---- Decisions.

type DecisionBody =
  | {
      readonly outcome: "approve";
      readonly shows: { readonly kind: "exact"; readonly variant_id: string } | { readonly kind: "representative" };
      readonly rights_basis: "owned" | "licensed" | "permission";
      readonly source: string;
      readonly alt_text: string;
      readonly identity_checked: true;
      readonly reason?: string;
    }
  | { readonly outcome: "reject"; readonly reason: string };

/** What a decision reads of an image under its lock. */
interface Locked {
  readonly decision: Decision | null;
  readonly kind: ImageKind | null;
  readonly exact_for: string | null;
  readonly status: string;
  readonly version: number;
}

/** The image's lock (ADR-054): `FOR NO KEY UPDATE` to change it, `FOR SHARE` to name it as replacement. */
async function lockImage(tx: Tx, imageId: string, mode: "change" | "share"): Promise<Locked | undefined> {
  const strength = mode === "change" ? tx`FOR NO KEY UPDATE OF i` : tx`FOR SHARE OF i`;
  const [row] = await tx<Locked[]>`
    SELECT i.decision, i.kind, i.exact_for, u.status, i.version
    FROM app.catalog_image i JOIN app.upload u ON u.id = i.upload_id
    WHERE i.id = ${imageId} ${strength}`;
  return row;
}

/**
 * Studio's decision on a checked image (decideCatalogImage; S02 / Approbation d'une photo; cat §4.1,
 * §4.2; T71): the receipt; the policy before the locks; an exact image's variant `FOR SHARE`, then the
 * image (ADR-054); the clock; the policy again; NOT_FOUND; `If-Match` (missing, INVALID_REQUEST; stale,
 * VERSION_CONFLICT); an image not waiting for review, STATE_CONFLICT. Approve: an exact image's
 * variant a variant's entry, not archived, else INVALID_REQUEST naming `shows`; the approval's record
 * (rights basis, source, alt text, what it shows, the operator and the time), the worker's
 * `catalog_image.derive` job, the audit event with the optional reason, the outbox event. Reject: its
 * reason and the audit event.
 */
export async function decideCatalogImage(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { image_id: imageId } = request.params as { image_id: string };
  const body = request.body as DecisionBody;
  const expected = ifMatch(request.headers["if-match"]);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin((tx) => refusalBefore(deps, request, "decideCatalogImage", imageId, tx));
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerOf(request),
    operationId: "decideCatalogImage",
    key,
    hash: requestHash(request.method, request.url, body),
    // The key reused on an image that doesn't exist answers as that image does (T7).
    mayReplay: (tx: Tx) => refusalBefore(deps, request, "decideCatalogImage", imageId, tx),
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = studioActor(request, "decideCatalogImage", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const exactFor = body.outcome === "approve" && body.shows.kind === "exact" ? body.shows.variant_id : null;
    const [variant] =
      exactFor === null
        ? []
        : await tx<{ kind: string; archived: boolean }[]>`
            SELECT kind, archived_at IS NOT NULL AS archived FROM app.catalog_entry WHERE id = ${exactFor} FOR SHARE`;
    const image = await lockImage(tx, imageId, "change");
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "decideCatalogImage", now);
    if ("refusal" in actor) return actor;
    if (image === undefined) return { refusal: "NOT_FOUND" };
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (image.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: image.version } };
    if (image.decision !== null || image.status !== "ready") return { refusal: "STATE_CONFLICT" };
    const at = pgInstant(now.epochMicroseconds);
    if (body.outcome === "reject") {
      await tx`
        UPDATE app.catalog_image
        SET decision = 'rejected', reason = ${body.reason}, decided_by = ${actor.userId}, decided_at = ${at},
            version = version + 1, updated_at = ${at}
        WHERE id = ${imageId}`;
      await audit(tx, {
        actorId: actor.userId,
        action: "catalog_image.reject",
        targetType: "catalog_image",
        targetId: imageId,
        reason: body.reason,
        requestId: request.id,
        now,
      });
    } else {
      if (exactFor !== null && (variant?.kind !== "variant" || variant.archived)) {
        return { refusal: "INVALID_REQUEST", facts: { param: "shows" } };
      }
      const [made] = await tx<{ version: number }[]>`
        UPDATE app.catalog_image
        SET decision = 'approved', kind = ${body.shows.kind}, exact_for = ${exactFor},
            rights_basis = ${body.rights_basis}, source = ${body.source}, alt_text = ${body.alt_text},
            approved_by = ${actor.userId}, approved_at = ${at}, decided_by = ${actor.userId}, decided_at = ${at},
            version = version + 1, updated_at = ${at}
        WHERE id = ${imageId}
        RETURNING version`;
      if (made === undefined) throw new Error("catalog-images: the image went missing under its lock");
      await jobDue(tx, "catalog_image.derive", imageId, newId("job"), now);
      await audit(tx, {
        actorId: actor.userId,
        action: "catalog_image.approve",
        targetType: "catalog_image",
        targetId: imageId,
        reason: body.reason ?? null,
        requestId: request.id,
        now,
      });
      await outbox(tx, {
        type: "catalog_image.approved",
        aggregateType: "catalog_image",
        aggregateId: imageId,
        aggregateVersion: made.version,
        requestId: request.id,
        now,
        payload: { image_id: imageId, kind: body.shows.kind, ...(exactFor === null ? {} : { entry_id: exactFor }) },
      });
    }
    return {
      ok: {
        status: 201,
        audience: "studio",
        schema: "StudioCatalogImage",
        value: await readBack(deps, tx, imageId),
        now,
      },
    };
  });
}

/**
 * The main image each entry's card shows now, by entry, none for the placeholder: its latest published version's, or its
 * draft's before the first publication. One whose squares aren't made yet isn't shown (its approval's job makes them).
 */
async function cardImages(tx: Tx, entryIds: readonly string[]): Promise<Map<string, string>> {
  const rows = await tx<{ entry_id: string; shown_images: ShownImage[] }[]>`
    SELECT v.entry_id, ${shownImagesSql(tx)} AS shown_images
    FROM (SELECT DISTINCT ON (x.entry_id) x.entry_id, x.image_id, x.more_image_ids FROM app.catalog_version x
          WHERE x.entry_id = ANY (${[...entryIds]}::text[]) AND x.state <> 'discarded'
          ORDER BY x.entry_id, x.state = 'published' DESC, x.number DESC) v`;
  return new Map(
    rows.flatMap((row) => {
      const main = mainImage(row);
      return main === null ? [] : [[row.entry_id, main.id] as const];
    }),
  );
}

/**
 * Withdraws an approved image (revokeCatalogImage; S02 / Photo retirée; cat §4.3; ADR-046; T64): the
 * receipt; the policy before the locks; the image `FOR NO KEY UPDATE` and its replacement `FOR SHARE`, in
 * code-point order (ADR-054); the clock; the policy again; NOT_FOUND; `If-Match`; an image not
 * approved, STATE_CONFLICT; a replacement that's the image itself, not approved, or not allowed on
 * every entry that shows the image now (an exact one only when they're all its own variant),
 * INVALID_REQUEST naming `replacement_image_id`. Then the revocation, with its reason and replacement;
 * the worker's `catalog_image.withdraw` job; the audit and outbox events. No version changes (T64):
 * from this commit every read shows each entry listed with the replacement in its place, or without
 * it: its next image is the main one, and the placeholder stands when none is left (ADR-084).
 */
export async function revokeCatalogImage(
  deps: Deps,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const { image_id: imageId } = request.params as { image_id: string };
  const body = request.body as { reason: string; replacement_image_id?: string };
  const expected = ifMatch(request.headers["if-match"]);
  const key = idempotencyKey(request.headers["idempotency-key"]);
  if (key === undefined) {
    const refused = await deps.sql.begin((tx) => refusalBefore(deps, request, "revokeCatalogImage", imageId, tx));
    if (refused) return problem(reply, refused.refusal);
    return problem(reply, "INVALID_REQUEST", { param: "Idempotency-Key" });
  }
  const receipt = {
    callerId: callerOf(request),
    operationId: "revokeCatalogImage",
    key,
    hash: requestHash(request.method, request.url, body),
    mayReplay: (tx: Tx) => refusalBefore(deps, request, "revokeCatalogImage", imageId, tx),
  };
  return runCommand(deps, reply, receipt, async (tx): Promise<Outcome> => {
    const first = studioActor(request, "revokeCatalogImage", await deps.clock.sample(tx));
    if ("refusal" in first) return first;
    const replacementId = body.replacement_image_id ?? null;
    let image: Locked | undefined;
    let replacement: Locked | undefined;
    if (replacementId === null || replacementId === imageId) {
      image = await lockImage(tx, imageId, "change");
    } else if (imageId < replacementId) {
      image = await lockImage(tx, imageId, "change");
      replacement = await lockImage(tx, replacementId, "share");
    } else {
      replacement = await lockImage(tx, replacementId, "share");
      image = await lockImage(tx, imageId, "change");
    }
    const now = await deps.clock.sample(tx);
    const actor = studioActor(request, "revokeCatalogImage", now);
    if ("refusal" in actor) return actor;
    if (image === undefined) return { refusal: "NOT_FOUND" };
    if (expected === undefined) return { refusal: "INVALID_REQUEST", facts: { param: "If-Match" } };
    if (image.version !== expected) return { refusal: "VERSION_CONFLICT", facts: { current_version: image.version } };
    if (image.decision !== "approved") return { refusal: "STATE_CONFLICT" };
    const entries = await tx<EntryRef[]>`
      SELECT s.id, s.kind, s.title FROM (${shownBy(tx, tx`${imageId}::text`)}) s
      ORDER BY s.title COLLATE app.fr, s.id COLLATE "C"`;
    if (replacementId !== null) {
      const allowed =
        replacementId !== imageId &&
        replacement?.decision === "approved" &&
        entries.every((entry) => replacement.kind === "representative" || replacement.exact_for === entry.id);
      if (!allowed) return { refusal: "INVALID_REQUEST", facts: { param: "replacement_image_id" } };
    }
    const at = pgInstant(now.epochMicroseconds);
    const [made] = await tx<{ version: number }[]>`
      UPDATE app.catalog_image
      SET decision = 'revoked', reason = ${body.reason}, replacement_id = ${replacementId},
          decided_by = ${actor.userId}, decided_at = ${at}, version = version + 1, updated_at = ${at}
      WHERE id = ${imageId}
      RETURNING version`;
    if (made === undefined) throw new Error("catalog-images: the image went missing under its lock");
    await jobDue(tx, "catalog_image.withdraw", imageId, newId("job"), now);
    await audit(tx, {
      actorId: actor.userId,
      action: "catalog_image.revoke",
      targetType: "catalog_image",
      targetId: imageId,
      reason: body.reason,
      requestId: request.id,
      now,
    });
    await outbox(tx, {
      type: "catalog_image.revoked",
      aggregateType: "catalog_image",
      aggregateId: imageId,
      aggregateVersion: made.version,
      requestId: request.id,
      now,
      payload: { image_id: imageId, ...(replacementId === null ? {} : { replacement_image_id: replacementId }) },
    });
    const shows = await cardImages(
      tx,
      entries.map((entry) => entry.id),
    );
    return {
      ok: {
        status: 201,
        audience: "studio",
        schema: "CatalogImageRevocation",
        value: {
          image: await readBack(deps, tx, imageId),
          entries: entries.map((entry) => {
            const main = shows.get(entry.id);
            return {
              entry: { id: entry.id, kind: entry.kind, title: entry.title },
              ...(main === undefined ? { now_shows: "placeholder" } : { now_shows: "image", image_id: main }),
            };
          }),
          revoked_at: contractInstant(now.epochMicroseconds),
          server_time: contractInstant(now.epochMicroseconds),
        },
        now,
      },
    };
  });
}

/**
 * Whether the trigger that guards a version's image (db/migrations/0017,
 * `app.check_catalog_version_image`) refused a write: an image revoked, or changed, after the command
 * read it without a lock (ADR-054). The command then answers as its own check would have.
 */
export function imageRefused(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "23514" &&
    error.message.startsWith("app.catalog_version: image refused:")
  );
}

/** An image a version names, with its classification (the contract's StudioCatalogImageRef). */
export interface NamedImage {
  readonly id: string;
  readonly kind: ImageKind;
}

/**
 * The images `ids`, in their order, when a version of entry `entryId` (null for an entry not made yet) may name every one:
 * approved, and representative or exact for that entry itself (cat §4.1; T71); null when one of them may not. Read without
 * a lock (ADR-054): the database's trigger checks them again under a share lock as the version is written.
 */
export async function imagesAllowed(
  sql: Sql,
  ids: readonly string[],
  entryId: string | null,
): Promise<NamedImage[] | null> {
  const rows = await sql<NamedImage[]>`
    SELECT id, kind FROM app.catalog_image
    WHERE id = ANY (${[...ids]}::text[]) AND decision = 'approved' AND (kind = 'representative' OR exact_for = ${entryId})`;
  const allowed = new Map(rows.map((row) => [row.id, row]));
  const named = ids.flatMap((id) => allowed.get(id) ?? []);
  return named.length === ids.length ? named : null;
}
