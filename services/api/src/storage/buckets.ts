// Storage's two buckets on each Supabase project (ADR-010, ADR-038; docs/plans/stage-1-storage.md).
// The API (slice 5) reads them to sign uploads and read URLs; `ops storage` makes them and puts their
// settings back; the probe checks them. Their settings live here alone, so the three never differ.

export interface BucketSpec {
  /** Storage's id, which is also its name. */
  readonly id: string;
  /** Whether Storage serves its objects to anyone at `/object/public/…`, past row-level security. */
  readonly public: boolean;
  /** The largest object Storage takes, in bytes. */
  readonly fileSizeLimit: number;
  /** The only `Content-Type`s Storage takes. */
  readonly allowedMimeTypes: readonly string[];
}

/**
 * Pending uploads, the worker's checked copies and a private photo's small one (T52), verification documents,
 * branch photos (a published storefront's have a public copy too: ADR-056), the catalog's original photographs
 * (ADR-046), and voice recordings while they're transcribed (`voice/<id>`, ADR-060): read only through the short-lived URLs the
 * API signs after its check, or by the API itself (T14). Its size and types are the contract's
 * `UploadCreate`, `CatalogImageUploadRequest` and `VoiceRecordingCreate` together (buckets.test.ts holds
 * them so), so Storage refuses at the door a type the API would refuse; the API reads a recording up to its
 * own limit, 1 MB.
 */
export const PRIVATE_BUCKET: BucketSpec = {
  id: "monbro-private",
  public: false,
  fileSizeLimit: 10_000_000,
  allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf", "audio/mp4"],
};

/**
 * The worker's derivatives of approved photographs, and nothing else (ADR-010, ADR-046, ADR-056): the
 * catalog's squares at `catalog/<image id>/<n>/<side>.jpg` (../catalog-image-jobs.ts) and a published
 * storefront's photos at `branch/<key>/<n>.jpg` (../branch-photo-jobs.ts). `ops storage` puts these
 * settings in place.
 */
export const PUBLIC_BUCKET: BucketSpec = {
  id: "monbro-public",
  public: true,
  fileSizeLimit: 2_000_000,
  allowedMimeTypes: ["image/jpeg"],
};

/**
 * A catalog square's path in the public bucket: the image, its derivatives' number (raised each time
 * they're made, so a URL never serves two pictures: ADR-046), its side. The worker puts it
 * (../catalog-image-jobs.ts); the API names it, through `publicUrl`, only for an image approved with
 * its squares made (../catalog-images.ts).
 */
export function derivativePath(imageId: string, number: number, side: number): string {
  return `catalog/${imageId}/${String(number)}/${String(side)}.jpg`;
}

/**
 * The path in the public bucket of a storefront photo's public copy, the large one or the small one, each
 * at its own number (db/migrations/0107): the key drawn for its copies (never the photo's own id, which the
 * storefront doesn't show: T9), then the copy's number (taken before the copy is put, never reused, so a
 * URL never serves two pictures: ADR-046, ADR-056). The worker puts it and removes it
 * (../branch-photo-jobs.ts); the API names it, through `publicUrl`, only for a live copy of a photo shown
 * on a published storefront (../photos.ts `publicPhotos`).
 */
export function branchPhotoPath(key: string, number: number): string {
  return `branch/${key}/${String(number)}.jpg`;
}

export const BUCKETS: readonly BucketSpec[] = [PRIVATE_BUCKET, PUBLIC_BUCKET];

/**
 * The `Cache-Control` every object of the private bucket is put with, which Storage serves back with
 * it, so no cache between keeps a private file past its signed URL (T14). Slice 5's signed uploads
 * set it too; the probe's test object does.
 */
export const PRIVATE_CACHE_CONTROL = "no-store";

/**
 * The `Cache-Control` of a public derivative: an hour. Its path changes whenever it's made again
 * (ADR-046's versioned paths), so a longer life would serve no wrong picture; but a revoked one is
 * removed, and a browser keeps its copy, and Supabase's CDN may too (its Smart CDN, from the Pro plan,
 * drops a deleted object within 60 seconds; Supabase advises a short browser life for objects that may
 * be deleted: docs/LIMITATIONS.md). An hour bounds how long a revoked photograph outlives its removal
 * in a cache of Mon Bro's own host; a copy a chat app or another site fetched can't be recalled (the
 * contract's `CatalogImageRevocation`).
 */
export const PUBLIC_CACHE_CONTROL = "public, max-age=3600";
