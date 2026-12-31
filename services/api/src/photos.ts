// A branch's photos (the contract's Branch.photos and `photo_upload_ids`; M20; F22, F25; ADR-010; T7,
// T14, T24; docs/plans/stage-1-verification.md section 1). A photo is a ready `branch_photo` upload of
// the branch's merchant, attached in its place on the list; its id is the upload's. One taken off is
// kept, detached, and never attached again (the history, F25; Studio's evidence, spec §19).
//
// The branch's staff, its owner's storefront preview and Studio get a signed read URL of the worker's
// checked copy, an hour long, signed after the answer's transaction in one call, so nothing outside the
// database is asked while a lock is held (T24), and never stored (a receipt keeps the answer without it).
// A published storefront's public page names each photo's public copy instead (ADR-056), which the
// worker makes while the photo is shown and removes once it isn't (./branch-photo-jobs.ts; FQ89):
// attaching a photo queues its copy, taking one off queues its removal.

import type postgres from "postgres";
import type { Refused } from "./pro.ts";
import { decide } from "./authz/decide.ts";
import type { Person } from "./authz/actor.ts";
import type { Deps } from "./deps.ts";
import { newId } from "./ids.ts";
import { jobDue } from "./jobs.ts";
import { branchPhotoPath, PRIVATE_BUCKET, PUBLIC_BUCKET } from "./storage/buckets.ts";
import type { StorageAdapter } from "./storage/supabase.ts";
import type { ServerNow } from "./time/clock.ts";
import { contractInstant, pgInstant } from "./time/instants.ts";
import { checkedPath, smallPath } from "./uploads.ts";

/** How long a photo's signed read URL works: long enough to show a screen, short enough to stay private. */
export const PHOTO_URL_SECONDS = 3600;
/** Taken off a private photo's `url_expires_at`, for the clocks between the database and Storage. */
export const PRIVATE_PHOTO_MARGIN_SECONDS = 30;

/** A photo's facts as the database has them: the contract's PublicPhoto, before its URL is signed. */
export interface PhotoFacts {
  readonly id: string;
  readonly width: number;
  readonly height: number;
}

/** The photos attached to each of `branchIds`, in their order (a branch with none maps to an empty list). */
export async function photosOf(
  tx: postgres.TransactionSql,
  branchIds: readonly string[],
): Promise<Map<string, PhotoFacts[]>> {
  const photos = new Map<string, PhotoFacts[]>(branchIds.map((id) => [id, []]));
  if (branchIds.length === 0) return photos;
  const rows = await tx<{ branch_id: string; id: string; width: number; height: number }[]>`
    SELECT p.branch_id, p.upload_id AS id, u.width, u.height
    FROM app.branch_photo p JOIN app.upload u ON u.id = p.upload_id
    WHERE p.branch_id = ANY(${branchIds as string[]}) AND p.detached_at IS NULL
    ORDER BY p.branch_id, p.position, p.upload_id
  `;
  for (const row of rows) photos.get(row.branch_id)?.push({ id: row.id, width: row.width, height: row.height });
  return photos;
}

/**
 * A photo's live public copy (db/migrations/0031): its key, its number and its size, and the number of the
 * small one made with it, or null when there's none yet (0107). Not the photo's own id, which the shop's forms
 * use and a public answer never carries (T9): nothing on the public path has it.
 */
export interface CopyFacts {
  readonly key: string;
  readonly copy: number;
  readonly small: number | null;
  readonly width: number;
  readonly height: number;
}

/** The contract's StorefrontPhoto: a public copy's address and size, its small copy's address, and nothing else. */
export interface StorefrontPhoto {
  readonly url: string;
  readonly small_url?: string;
  readonly width: number;
  readonly height: number;
}

/**
 * Each branch's attached photos with a live public copy, in their order: its public page's, whose first is the shop's
 * image in a list. Whether the branch shows its photos is the caller's to have asked; a photo taken off is left out
 * whatever its copy.
 */
export async function publicCopiesOf(
  tx: postgres.TransactionSql,
  branchIds: readonly string[],
): Promise<Map<string, CopyFacts[]>> {
  const rows = await tx<(CopyFacts & { branch_id: string })[]>`
    SELECT p.branch_id, c.key, c.live AS copy, CASE WHEN c.small = c.live + 1 THEN c.small END AS small,
           c.width, c.height
    FROM app.branch_photo p JOIN app.branch_photo_copy c ON c.photo_id = p.upload_id
    WHERE p.branch_id = ANY(${branchIds as string[]}) AND p.detached_at IS NULL AND c.live IS NOT NULL
    ORDER BY p.position, p.upload_id
  `;
  const copies = new Map<string, CopyFacts[]>(branchIds.map((branchId) => [branchId, []]));
  for (const { branch_id: branchId, ...copy } of rows) copies.get(branchId)?.push(copy);
  return copies;
}

/** Each copy's StorefrontPhoto, at its address on the public bucket (no call to Storage). */
export function publicPhotos(
  storage: Pick<StorageAdapter, "publicUrl">,
  copies: readonly CopyFacts[],
): StorefrontPhoto[] {
  return copies.map((copy) => ({
    url: storage.publicUrl(PUBLIC_BUCKET.id, branchPhotoPath(copy.key, copy.copy)),
    ...(copy.small === null
      ? {}
      : { small_url: storage.publicUrl(PUBLIC_BUCKET.id, branchPhotoPath(copy.key, copy.small)) }),
    width: copy.width,
    height: copy.height,
  }));
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** The photo objects in `list`, if it is one: a projected answer's `photos`. */
export function photoList(list: unknown): Record<string, unknown>[] {
  return Array.isArray(list) ? list.filter(isRecord) : [];
}

/**
 * Signs a read URL for each photo, after the transaction, and puts it in the photo's `url`: one call
 * to Storage for all of them. A photo's checked copy is always there once attached; if Storage can't
 * sign one, the answer fails rather than show a photo as missing.
 */
export async function signPhotos(
  deps: Pick<Deps, "storage">,
  photos: readonly Record<string, unknown>[],
): Promise<void> {
  const ids = photos.map((photo) => photo["id"]).filter((id): id is string => typeof id === "string");
  const signed = await deps.storage.signReads(PRIVATE_BUCKET.id, ids.map(checkedPath), PHOTO_URL_SECONDS);
  for (const photo of photos) {
    const url = typeof photo["id"] === "string" ? signed.get(checkedPath(photo["id"])) : undefined;
    if (url === undefined) throw new Error("photos: a photo's read URL wasn't signed");
    photo["url"] = url;
  }
}

/**
 * The contract's PrivatePhoto for each `{ id }` in `photos` (a request's, an offer's, a case's evidence), or its
 * BranchProductPhoto for each `{ upload_id }` (a shop's own of a product, for its staff; ADR-104), once the
 * transaction is over with no lock held (T24): its two read URLs, an hour long (T14), signed in one call to Storage,
 * and until when they work, by the server's clock before the signature (`now`, or read here), less a margin.
 * `small_url` is the worker's small copy (T52), or the full one for a photo checked before there was any. Who may read
 * them is the caller's to have asked, and nothing here is ever kept: a receipt stores the answer without it.
 */
export async function signPrivatePhotos(
  deps: Pick<Deps, "storage" | "sql" | "clock">,
  photos: readonly Record<string, unknown>[],
  now?: ServerNow,
): Promise<void> {
  if (photos.length === 0) return;
  const at = now ?? (await deps.sql.begin((tx) => deps.clock.sample(tx)));
  const idOf = (photo: Record<string, unknown>) => photo["id"] ?? photo["upload_id"];
  const ids = photos.map(idOf).filter((id): id is string => typeof id === "string");
  const rows = await deps.sql.begin(
    (tx) => tx<{ id: string }[]>`SELECT id FROM app.upload WHERE id = ANY(${ids}) AND small_copy`,
  );
  const small = new Set(rows.map((row) => row.id));
  const paths = ids.flatMap((id) => (small.has(id) ? [checkedPath(id), smallPath(id)] : [checkedPath(id)]));
  const signed = await deps.storage.signReads(PRIVATE_BUCKET.id, paths, PHOTO_URL_SECONDS);
  const expires = contractInstant(
    at.epochMicroseconds + BigInt(PHOTO_URL_SECONDS - PRIVATE_PHOTO_MARGIN_SECONDS) * 1_000_000n,
  );
  for (const photo of photos) {
    const named = idOf(photo);
    const id = typeof named === "string" ? named : "";
    const url = signed.get(checkedPath(id));
    const smallUrl = small.has(id) ? signed.get(smallPath(id)) : url;
    if (url === undefined || smallUrl === undefined)
      throw new Error("photos: a private photo's read URL wasn't signed");
    photo["url"] = url;
    photo["small_url"] = smallUrl;
    photo["url_expires_at"] = expires;
  }
}

/** `runCommand`'s finish for a Branch answer: its photos' URLs signed. */
export function finishBranch(deps: Pick<Deps, "storage">) {
  return async (answer: Readonly<Record<string, unknown>>): Promise<Record<string, unknown>> => {
    const out = structuredClone(answer) as Record<string, unknown>;
    await signPhotos(deps, photoList(out["photos"]));
    return out;
  };
}

const PHOTOS: Refused = { refusal: "NOT_FOUND", facts: { param: "photo_upload_ids" } };
const NOT_READY: Refused = { refusal: "MEDIA_NOT_READY", facts: { param: "photo_upload_ids" } };

/**
 * Makes `ids` the branch's photos, in order (`photo_upload_ids`), under the branch's lock and then
 * the uploads' (`lockUploads`), which the command took before its clock (the slice's lock order). An id is one
 * of the branch's own photos, kept; or the caller's own `branch_photo` upload of this merchant, never
 * attached anywhere and not discarded (./upload-retention.ts), which `decide`'s `upload.create` still
 * lets the caller make: anything else is NOT_FOUND (T7), and one not ready MEDIA_NOT_READY. Answers
 * "unchanged" when `ids` are already the photos in that order, and writes nothing then.
 *
 * Each photo attached queues its public copy and each one taken off its copy's removal (ADR-056), in
 * code-point order: the worker asks whether the photo is shown (attached, and its branch's photos shown:
 * published, and not suspended, FQ89), so a photo of a branch not published yet is copied only once
 * Studio publishes it (./studio-verification.ts), and a removal with no copy is done at once.
 */
export async function attachPhotos(
  tx: postgres.TransactionSql,
  attach: {
    readonly branchId: string;
    readonly merchantId: string;
    readonly ids: readonly string[];
    readonly person: Person;
    readonly now: ServerNow;
  },
): Promise<"changed" | "unchanged" | Refused> {
  const current = (
    await tx<{ upload_id: string }[]>`
      SELECT upload_id FROM app.branch_photo
      WHERE branch_id = ${attach.branchId} AND detached_at IS NULL
      ORDER BY position, upload_id
    `
  ).map((row) => row.upload_id);
  if (current.length === attach.ids.length && current.every((id, index) => id === attach.ids[index])) {
    return "unchanged";
  }
  const added = [...attach.ids].filter((id) => !current.includes(id)).sort();
  if (added.length > 0) {
    if (
      !decide(
        attach.person,
        { action: "upload.create", merchantId: attach.merchantId, purpose: "branch_photo" },
        attach.now,
      ).allowed
    ) {
      return PHOTOS;
    }
    // After the uploads' lock, in a statement of its own, so it sees an attachment committed while
    // this command waited for it.
    const rows = await tx<
      { id: string; merchant_id: string; uploader_id: string; purpose: string; status: string; attached: boolean }[]
    >`
      SELECT u.id, u.merchant_id, u.uploader_id, u.purpose, u.status,
             EXISTS (SELECT 1 FROM app.branch_photo p WHERE p.upload_id = u.id) AS attached
      FROM app.upload u WHERE u.id = ANY(${added}) ORDER BY u.id
    `;
    const usable = rows.filter(
      (row) =>
        row.merchant_id === attach.merchantId &&
        row.uploader_id === attach.person.userId &&
        row.purpose === "branch_photo" &&
        row.status !== "discarded" &&
        !row.attached,
    );
    if (usable.length !== added.length) return PHOTOS;
    if (usable.some((row) => row.status !== "ready")) return NOT_READY;
  }
  const at = pgInstant(attach.now.epochMicroseconds);
  const gone = current.filter((id) => !attach.ids.includes(id));
  if (gone.length > 0) {
    await tx`
      UPDATE app.branch_photo SET detached_at = ${at}
      WHERE branch_id = ${attach.branchId} AND upload_id = ANY(${gone}) AND detached_at IS NULL
    `;
  }
  for (const [position, id] of attach.ids.entries()) {
    if (current.includes(id)) {
      await tx`UPDATE app.branch_photo SET position = ${position} WHERE upload_id = ${id} AND position <> ${position}`;
    } else {
      await tx`
        INSERT INTO app.branch_photo (upload_id, merchant_id, branch_id, position, attached_at)
        VALUES (${id}, ${attach.merchantId}, ${attach.branchId}, ${position}, ${at})
      `;
    }
  }
  for (const id of [...gone].sort()) await jobDue(tx, "branch_photo.withdraw", id, newId("job"), attach.now);
  for (const id of added) await jobDue(tx, "branch_photo.derive", id, newId("job"), attach.now);
  return "changed";
}
