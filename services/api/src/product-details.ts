// A shop's own details on a product, as the database keeps them (ADR-092; T9, T14, T54, T72; M07, B09, B11;
// docs/plans/stage-6-shop-details.md): a note, a recording, up to three photos of its own (ADR-104; T71;
// db/migrations/0115; docs/plans/stage-6-own-photos.md), or some of them, on the branch's registration of it. And what a
// branch says of itself on its page, its presentation, kept the same way (ADR-099; db/migrations/0113). Each change is a
// new set with an id of its own (`app.product_details`, db/migrations/0108), so an offer keeps the one it was sent with
// and a report names what was read. Here: how each reader's answer says them, the reads that find them, and their save.
// Who may hear a recording, or report a set, is ./authz/shop-details.ts's; the four operations of their own are in
// ./shop-details.ts, and Studio's in ./studio-moderation.ts.
//
// Buyers read the photos beside the shop's price of the day alone, by their public copies, which the worker makes while
// the product has them (./branch-photo-jobs.ts); an offer has photos of its own item, so it shows none of these.
//
// None of it reaches an index, a prompt or a transcript (T63, T68), and none grants a branch anything (T65).

import type postgres from "postgres";
import { holdsLink, tidyNote } from "@monbro/domain/text";
import type { ErrorFacts } from "./answers.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { publicPhotos, type CopyFacts, type PhotoFacts } from "./photos.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, fromMicros, pgInstant } from "./time/instants.ts";

type Tx = postgres.TransactionSql;

// ---- As each reader's answer says them.

/** The contract's `seconds`: a recording's length in whole seconds, from 1 to 30, as people count it. */
export const secondsOf = (ms: number): number => Math.min(30, Math.max(1, Math.round(ms / 1000)));

/** What a set says. */
interface Said {
  readonly id: string;
  readonly note: string | null;
  readonly sound_ms: number | null;
}

/** The contract's ShopDetails, for buyers and on offers: never the recording's own id (T14), nor a photo. */
const shopDetails = (row: Said): Record<string, unknown> => ({
  id: row.id,
  ...(row.note === null ? {} : { note: row.note }),
  ...(row.sound_ms === null ? {} : { voice: { seconds: secondsOf(row.sound_ms) } }),
});

/** A product's set now, or a branch's presentation, as the branch has it: hidden or not. */
export interface OwnDetails extends Said {
  /** The registration's id, or the branch's. */
  readonly on_id: string;
  readonly upload_id: string | null;
  /** In their order; none on a presentation. */
  readonly photos: readonly PhotoFacts[];
  readonly saved_us: string;
  readonly hidden_us: string | null;
}

const instant = (us: string) => contractInstant(fromMicros(us) ?? 0n);

/**
 * The contract's BranchProductDetails, for the branch's staff: with the recording's id and the photos', which the page
 * sends back. The photos' addresses are signed once the transaction is over (./photos.ts `signPrivatePhotos`).
 */
export const branchDetails = (row: OwnDetails): Record<string, unknown> => ({
  id: row.id,
  ...(row.note === null ? {} : { note: row.note }),
  ...(row.upload_id === null || row.sound_ms === null
    ? {}
    : { voice: { recording_id: row.upload_id, seconds: secondsOf(row.sound_ms) } }),
  ...(row.photos.length === 0
    ? {}
    : { photos: row.photos.map(({ id, width, height }) => ({ upload_id: id, width, height })) }),
  saved_at: instant(row.saved_us),
  ...(row.hidden_us === null ? {} : { taken_off_at: instant(row.hidden_us) }),
});

// ---- Finding them.

/** What a set is on: a product the branch registered, or the branch itself, for its presentation. */
export type On = "registration_id" | "branch_id";

/** The photos of the set `details` names, in their order, as a JSON list of PhotoFacts. */
export const photosWith = (tx: Tx, details: postgres.PendingQuery<postgres.Row[]>) => tx`
  COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.upload_id, 'width', f.width,
                                                                      'height', f.height) ORDER BY x.position)
            FROM app.product_photo x JOIN app.upload f ON f.id = x.upload_id
            WHERE x.details_id = ${details}), '[]'::jsonb)`;

/** The set each of these registrations, or branches, has now, by its id: taken off by Studio or not. */
export async function ownDetails(tx: Tx, on: On, ids: readonly string[]): Promise<Map<string, OwnDetails>> {
  if (ids.length === 0) return new Map();
  const rows = await tx<OwnDetails[]>`
    SELECT d.id, d.${tx(on)} AS on_id, d.note, d.upload_id, u.sound_ms, ${photosWith(tx, tx`d.id`)} AS photos,
           (EXTRACT(EPOCH FROM d.saved_at) * 1000000)::int8::text AS saved_us,
           (EXTRACT(EPOCH FROM d.hidden_at) * 1000000)::int8::text AS hidden_us
    FROM app.product_details d LEFT JOIN app.upload u ON u.id = d.upload_id
    WHERE d.${tx(on)} = ANY(${[...ids]}) AND d.ended_at IS NULL
  `;
  return new Map(rows.map((row) => [row.on_id, row] as const));
}

/** What the branch says of itself to buyers, never one Studio took off (B31, W03). */
export async function presentationOf(tx: Tx, branchId: string): Promise<Record<string, unknown> | undefined> {
  const own = (await ownDetails(tx, "branch_id", [branchId])).get(branchId);
  return own === undefined || own.hidden_us !== null ? undefined : shopDetails(own);
}

/**
 * What the shops behind these prices of the day say of the pack, by the price's id (compareDailyPrices,
 * searchListedProducts; B05, B11), as the contract's ShopProductDetails: their details now, never ones Studio took off,
 * with the photos whose public copy is ready (ADR-104), and no photo's own id (T9). Nothing for a set of photos none of
 * which is ready yet. The caller says which prices count (./authz/prices.ts), which a suspended shop's never do.
 */
export async function detailsBeside(
  tx: Tx,
  priceIds: readonly string[],
  storage: Parameters<typeof publicPhotos>[0],
): Promise<Map<string, Record<string, unknown>>> {
  if (priceIds.length === 0) return new Map();
  const rows = await tx<(Said & { price_id: string; copies: readonly CopyFacts[] })[]>`
    SELECT q.id AS price_id, d.id, d.note, u.sound_ms,
           COALESCE((SELECT pg_catalog.jsonb_agg(
                              pg_catalog.jsonb_build_object('key', c.key, 'copy', c.live, 'small',
                                                            CASE WHEN c.small = c.live + 1 THEN c.small END,
                                                            'width', c.width, 'height', c.height) ORDER BY x.position)
                     FROM app.product_photo x JOIN app.branch_photo_copy c ON c.photo_id = x.upload_id
                     WHERE x.details_id = d.id AND c.live IS NOT NULL), '[]'::jsonb) AS copies
    FROM app.retail_quote q
    JOIN app.branch_product p ON p.branch_id = q.branch_id AND p.variant_id = q.variant_id AND p.condition = 'new'
                             AND p.state = 'active'
    JOIN app.product_details d ON d.registration_id = p.id AND d.ended_at IS NULL AND d.hidden_at IS NULL
    LEFT JOIN app.upload u ON u.id = d.upload_id
    WHERE q.id = ANY(${[...priceIds]})
  `;
  return new Map(
    rows
      .filter((row) => row.note !== null || row.sound_ms !== null || row.copies.length > 0)
      .map((row) => {
        const photos = row.copies.length === 0 ? {} : { photos: publicPhotos(storage, row.copies) };
        return [row.price_id, { ...shopDetails(row), ...photos }] as const;
      }),
  );
}

/** What each offer's current version was sent with, by offer id: never details Studio took off since. */
export async function detailsSentWith(
  tx: Tx,
  offers: readonly { readonly id: string; readonly version: number }[],
): Promise<Map<string, Record<string, unknown>>> {
  if (offers.length === 0) return new Map();
  const rows = await tx<(Said & { offer_id: string })[]>`
    SELECT ov.offer_id, d.id, d.note, u.sound_ms
    FROM ROWS FROM (pg_catalog.unnest(${offers.map((offer) => offer.id)}::text[]),
                   pg_catalog.unnest(${offers.map((offer) => offer.version)}::int4[]))
      AS asked (offer_id, version)
    JOIN app.offer_version ov ON ov.offer_id = asked.offer_id AND ov.version = asked.version
    JOIN app.product_details d ON d.id = ov.details_id AND d.hidden_at IS NULL
    LEFT JOIN app.upload u ON u.id = d.upload_id
  `;
  return new Map(rows.map((row) => [row.offer_id, shopDetails(row)] as const));
}

/**
 * The set a version sent now takes with it (T72): the product's, unless Studio took it off; null for none, or for
 * photos alone, which an offer doesn't show. The caller holds the registration, which every change of its details takes
 * whole.
 */
export async function detailsToSend(tx: Tx, registrationId: string): Promise<string | null> {
  const [row] = await tx<{ id: string }[]>`
    SELECT id FROM app.product_details
    WHERE registration_id = ${registrationId} AND ended_at IS NULL AND hidden_at IS NULL
      AND (note IS NOT NULL OR upload_id IS NOT NULL)
  `;
  return row?.id ?? null;
}

/** An answer kept by a receipt, whole but for details Studio took off since it was given. */
export async function withoutHiddenDetails(deps: Pick<Deps, "sql">, answer: Record<string, unknown>): Promise<void> {
  const id = (answer["details"] as { id?: unknown } | undefined)?.id;
  if (typeof id !== "string") return;
  const shown = await deps.sql.begin(async (tx) => {
    const [row] = await tx`SELECT 1 FROM app.product_details WHERE id = ${id} AND hidden_at IS NULL`;
    return row !== undefined;
  });
  if (!shown) delete answer["details"];
}

// ---- Saving them (saveBranchProduct; updateBranch for a presentation).

/** What the save sends (the contract's BranchProductDetailsSave): the whole of them. */
export interface DetailsSave {
  readonly note?: string;
  readonly recording_id?: string;
  /** A product's alone, never a presentation's (ADR-104). */
  readonly photo_upload_ids?: readonly string[];
}

/** The most a note holds, in characters as the contract and the database count them. */
const NOTE_MAX = 300;

/** The details a save asks for, its note as others will read it. */
export interface Asked {
  readonly note: string | null;
  readonly uploadId: string | null;
  /** The photos' uploads, in order; undefined when the save says nothing of them, so they stay as they are. */
  readonly photoIds: readonly string[] | undefined;
}

/** What `save` asks for; or null when its note can't be kept: nothing to read in it, too long, a link or an address. */
export function askedDetails(save: DetailsSave): Asked | null {
  const rest = { uploadId: save.recording_id ?? null, photoIds: save.photo_upload_ids };
  if (save.note === undefined) return { note: null, ...rest };
  const note = tidyNote(save.note);
  return note === "" || Array.from(note).length > NOTE_MAX || holdsLink(note) ? null : { note, ...rest };
}

/** The uploads a save of `asked` reads or keeps, whose locks it takes before the clock (./uploads.ts `lockUploads`). */
export const uploadsOf = (asked: Asked, before: OwnDetails | undefined): string[] => [
  ...(asked.uploadId === null ? [] : [asked.uploadId]),
  ...(asked.photoIds ?? before?.photos.map((photo) => photo.id) ?? []),
];

/** Who saves, and at which branch. */
interface By {
  readonly personId: string;
  readonly branchId: string;
}

/** What a set says and shows, whole. */
interface Whole {
  readonly note: string | null;
  readonly uploadId: string | null;
  readonly photoIds: readonly string[];
}

type Judged =
  | { readonly change: false }
  | { readonly change: true; readonly to: Whole }
  | { readonly refusal: "NOT_FOUND" | "MEDIA_NOT_READY"; readonly facts: ErrorFacts };

type Upload = "ready" | "not_ready" | "missing";

const sameList = (one: readonly string[], other: readonly string[]) =>
  one.length === other.length && one.every((id, place) => id === other[place]);

/**
 * What `asked` makes of what the product or the branch has (`before`), or why it can't: a recording, or a photo in its
 * place, that's neither theirs, still shown, nor the caller's own for this branch, or this shop, never saved before,
 * NOT_FOUND, the same for each (T7); one the worker hasn't passed, MEDIA_NOT_READY; each naming itself, the recording
 * before the photos. The same as before changes nothing, taken off or not; what differs from details Studio took off
 * starts without their photos. Read under the registration's lock, or the branch's, and the uploads' (`lockUploads`).
 */
export async function judgeDetails(
  tx: Tx,
  asked: Asked,
  before: OwnDetails | undefined,
  by: By,
  within: "details" | "presentation",
): Promise<Judged> {
  const { note, uploadId } = asked;
  const had = before?.photos.map((photo) => photo.id) ?? [];
  const same = note === (before?.note ?? null) && uploadId === (before?.upload_id ?? null);
  if (same && sameList(asked.photoIds ?? had, had)) return { change: false };
  // Nothing Studio took off is there to keep.
  const kept =
    before?.hidden_us === null ? { uploadId: before.upload_id, photoIds: had } : { uploadId: null, photoIds: [] };
  const photoIds = asked.photoIds ?? kept.photoIds;
  if (uploadId !== null && uploadId !== kept.uploadId) {
    const found = await uploadFor(tx, uploadId, by);
    if (found !== "ready") return refusalOf(found, `${within}.recording_id`);
  }
  for (const [place, photoId] of photoIds.entries()) {
    if (kept.photoIds.includes(photoId)) continue;
    const found = await photoFor(tx, photoId, by);
    if (found !== "ready") return refusalOf(found, `${within}.photo_upload_ids.${String(place)}`);
  }
  return { change: true, to: { note, uploadId, photoIds } };
}

const refusalOf = (found: "not_ready" | "missing", param: string) =>
  ({ refusal: found === "missing" ? "NOT_FOUND" : "MEDIA_NOT_READY", facts: { param } }) as const;

const standing = (row: { ready: boolean } | undefined): Upload =>
  row === undefined ? "missing" : row.ready ? "ready" : "not_ready";

/** The caller's own recording for the branch, never saved before. */
async function uploadFor(tx: Tx, id: string, by: By): Promise<Upload> {
  const [upload] = await tx<{ ready: boolean }[]>`
    SELECT u.status = 'ready' AS ready FROM app.upload u
    WHERE u.id = ${id} AND u.purpose = 'product_voice' AND u.branch_id = ${by.branchId}
      AND u.uploader_id = ${by.personId} AND u.status <> 'discarded'
      AND NOT EXISTS (SELECT 1 FROM app.product_details d WHERE d.upload_id = u.id)
  `;
  return standing(upload);
}

/** The caller's own photo of a product for the branch's shop, never saved before. */
async function photoFor(tx: Tx, id: string, by: By): Promise<Upload> {
  const [upload] = await tx<{ ready: boolean }[]>`
    SELECT u.status = 'ready' AS ready FROM app.upload u JOIN app.branch b ON b.merchant_id = u.merchant_id
    WHERE u.id = ${id} AND u.purpose = 'product_photo' AND b.id = ${by.branchId}
      AND u.uploader_id = ${by.personId} AND u.status <> 'discarded'
      AND NOT EXISTS (SELECT 1 FROM app.product_photo x WHERE x.upload_id = u.id)
  `;
  return standing(upload);
}

/**
 * Ends what the product or the branch had, and gives it what's asked, if anything is: a new set. A product's photos may
 * have changed with it, so the caller tells their public copies' jobs, its own locks taken (./branch-photo-jobs.ts
 * `photosMoved`).
 */
export async function changeDetails(
  tx: Tx,
  on: On,
  id: string,
  to: Whole,
  by: { readonly personId: string; readonly now: ServerNow },
): Promise<void> {
  const at = pgInstant(by.now.epochMicroseconds);
  await tx`
    UPDATE app.product_details SET ended_at = GREATEST(${at}::timestamptz, saved_at)
    WHERE ${tx(on)} = ${id} AND ended_at IS NULL
  `;
  if (to.note === null && to.uploadId === null && to.photoIds.length === 0) return;
  const detailsId = newId("pdt");
  await tx`
    INSERT INTO app.product_details (id, ${tx(on)}, note, upload_id, photos, saved_by, saved_at)
    VALUES (${detailsId}, ${id}, ${to.note}, ${to.uploadId}, ${to.photoIds.length}, ${by.personId}, ${at})
  `;
  if (to.photoIds.length === 0) return;
  await tx`
    INSERT INTO app.product_photo (details_id, position, upload_id)
    SELECT ${detailsId}, photo.place - 1, photo.id
    FROM pg_catalog.unnest(${[...to.photoIds]}::text[]) WITH ORDINALITY AS photo (id, place)
  `;
}
