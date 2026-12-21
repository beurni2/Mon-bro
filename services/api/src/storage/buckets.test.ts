import {
  CatalogImageContentType,
  CatalogImageUploadRequest,
  UploadContentType,
  UploadCreate,
  VoiceRecordingCreate,
} from "@monbro/contracts";
import { describe, expect, it } from "vitest";
import { BUCKETS, PRIVATE_BUCKET, PUBLIC_BUCKET } from "./buckets.ts";

describe("Storage's buckets", () => {
  it("take into the private bucket exactly what the contract lets an upload, a catalog photograph or a recording be", () => {
    const enumOf = (schema: unknown) => (schema as { enum: string[] }).enum;
    const maximumOf = (schema: unknown) =>
      (schema as { properties: { byte_size: { maximum: number } } }).properties.byte_size.maximum;
    const recording = (VoiceRecordingCreate as unknown as { properties: { content_type: { const: string } } })
      .properties.content_type.const;
    const types = new Set([...enumOf(UploadContentType), ...enumOf(CatalogImageContentType), recording]);
    expect([...PRIVATE_BUCKET.allowedMimeTypes].sort()).toEqual([...types].sort());
    expect(PRIVATE_BUCKET.fileSizeLimit).toBe(maximumOf(UploadCreate));
    expect(PRIVATE_BUCKET.fileSizeLimit).toBe(maximumOf(CatalogImageUploadRequest));
    // A recording is far smaller: the API reads at most its own limit.
    expect(maximumOf(VoiceRecordingCreate)).toBeLessThanOrEqual(PRIVATE_BUCKET.fileSizeLimit);
  });

  it("have one public bucket, the derivatives', which takes only photos", () => {
    expect(BUCKETS.filter((bucket) => bucket.public)).toEqual([PUBLIC_BUCKET]);
    expect(PUBLIC_BUCKET.allowedMimeTypes.every((type) => type.startsWith("image/"))).toBe(true);
    expect(PUBLIC_BUCKET.fileSizeLimit).toBeLessThanOrEqual(PRIVATE_BUCKET.fileSizeLimit);
  });

  it("are two, with ids in Storage's form", () => {
    expect(BUCKETS.map((bucket) => bucket.id)).toEqual(["monbro-private", "monbro-public"]);
    for (const bucket of BUCKETS) expect(bucket.id).toMatch(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/u);
  });
});
