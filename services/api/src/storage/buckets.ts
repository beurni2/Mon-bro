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
 * Pending uploads, the worker's checked copies, verification documents, photos until their
 * merchant is approved, and the catalog's original photographs (ADR-046): read only through the
 * short-lived URLs the API signs after its check (T14). Its size and types are the contract's
 * `UploadCreate` and `CatalogImageUploadRequest` together (buckets.test.ts holds them so), so Storage
 * refuses at the door what the API would refuse.
 */
export const PRIVATE_BUCKET: BucketSpec = {
  id: "monbro-private",
  public: false,
  fileSizeLimit: 10_000_000,
  allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
};

/**
 * The worker's derivatives of approved photographs, and nothing else (ADR-010, ADR-046): the catalog's
 * squares at `catalog/<image id>/<n>/<side>.jpg` (../catalog-image-jobs.ts). `ops storage` puts these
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

export const BUCKETS: readonly BucketSpec[] = [PRIVATE_BUCKET, PUBLIC_BUCKET];

/**
 * The `Cache-Control` every object of the private bucket is put with, which Storage serves back with
 * it, so no cache between keeps a private file past its signed URL (T14). Slice 5's signed uploads
 * set it too; the probe's test object does.
 */
export const PRIVATE_CACHE_CONTROL = "no-store";

/**
 * The `Cache-Control` of a public derivative: a year, never revalidated, since its path changes
 * whenever it's made again (ADR-046's versioned paths). A revoked one is removed, but a copy a cache
 * or a chat app already fetched can't be recalled (the contract's `CatalogImageRevocation`).
 */
export const PUBLIC_CACHE_CONTROL = "public, max-age=31536000, immutable";
