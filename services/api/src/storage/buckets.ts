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
 * Pending uploads, the worker's checked copies, verification documents, and photos until their
 * merchant is approved: read only through the short-lived URLs the API signs after its check (T14).
 * Its size and types are the contract's `UploadCreate` (buckets.test.ts holds them together), so
 * Storage refuses at the door what the API would refuse.
 */
export const PRIVATE_BUCKET: BucketSpec = {
  id: "monbro-private",
  public: false,
  fileSizeLimit: 10_000_000,
  allowedMimeTypes: ["image/jpeg", "image/png", "application/pdf"],
};

/**
 * The worker's derivatives of approved merchants' photos, and nothing else (ADR-010). Slice 5's
 * worker may change its size or type; `ops storage` then puts the new settings in place.
 */
export const PUBLIC_BUCKET: BucketSpec = {
  id: "monbro-public",
  public: true,
  fileSizeLimit: 2_000_000,
  allowedMimeTypes: ["image/jpeg"],
};

export const BUCKETS: readonly BucketSpec[] = [PRIVATE_BUCKET, PUBLIC_BUCKET];

/**
 * The `Cache-Control` every object of the private bucket is put with, which Storage serves back with
 * it, so no cache between keeps a private file past its signed URL (T14). Slice 5's signed uploads
 * set it too; the probe's test object does.
 */
export const PRIVATE_CACHE_CONTROL = "no-store";
