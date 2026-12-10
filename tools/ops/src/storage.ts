// `ops storage`: dev's two Storage buckets, made through Storage's API with the Supabase secret key
// or their settings put back, then the key staged on the API's Fly app (ADR-038;
// docs/plans/stage-1-storage.md). The buckets' settings are the API's own (`BUCKETS`,
// services/api/src/storage/buckets.ts). The probe's Storage checks (supabase-probe.ts) read buckets
// with the same helpers. No line carries the key, nor names a bucket that isn't ours: statuses,
// counts and our own ids only (T57).

import { BUCKETS, type BucketSpec } from "@monbro/api";
import { projectRef } from "./environment.ts";
import { OpsError } from "./ops-error.ts";

// A Supabase secret key (ADR-038): never the legacy `service_role` JWT, nor the publishable key.
const SECRET_KEY = /^sb_secret_[A-Za-z0-9_-]{8,}$/u;

/** `value`, which must be a Supabase secret key; the error never quotes it. */
export function secretKey(value: string): string {
  if (!SECRET_KEY.test(value)) {
    throw new OpsError(
      "SUPABASE_SECRET_KEY isn't a Supabase secret key (sb_secret_…): ADR-038 asks for one, not the legacy service_role key or the publishable key",
    );
  }
  return value;
}

/** Storage's address on the project. */
export const storageBase = (ref: string) => `https://${projectRef(ref)}.supabase.co/storage/v1`;

/** A key as supabase-js sends one that is no JWT: in `apikey`, and the same key again in `Authorization`. */
export const keyHeaders = (key: string) => ({ apikey: key, authorization: `Bearer ${key}` });

export interface StorageReply {
  readonly status: number;
  /** The body as JSON, or undefined when it isn't JSON. */
  readonly json: unknown;
  /** The body as it came, for an object read back. */
  readonly bytes: Uint8Array;
  /** The answer's headers: how Storage serves an object (its Content-Disposition). */
  readonly headers: Headers;
}

const TIMEOUT_MS = 20_000;
/** The most of a body read: Storage's lists and errors are far smaller, and the test object is 70 bytes. */
export const MAX_BODY_BYTES = 1_000_000;

/** The body, read up to MAX_BODY_BYTES; undefined past it. */
async function bodyOf(response: Response): Promise<Uint8Array | undefined> {
  if (response.body === null) return new Uint8Array();
  const reader = response.body.getReader() as {
    read(): Promise<{ readonly done: boolean; readonly value?: Uint8Array }>;
    cancel(): Promise<void>;
  };
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const read = await reader.read();
    if (read.done || read.value === undefined) break;
    const value = read.value;
    total += value.length;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}

/**
 * One call, its body read whole (up to MAX_BODY_BYTES) and kept from every message; undefined when
 * nothing answered in time, the body was larger, or Storage redirected: a call carrying a key follows
 * no redirect, so the key never reaches another host.
 */
export async function askStorage(
  fetcher: typeof fetch,
  url: string,
  init: RequestInit,
): Promise<StorageReply | undefined> {
  try {
    const response = await fetcher(url, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const bytes = await bodyOf(response);
    if (bytes === undefined) return undefined;
    let json: unknown;
    try {
      json = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      json = undefined;
    }
    return { status: response.status, json, bytes, headers: response.headers };
  } catch {
    return undefined;
  }
}

export interface StoredBucket {
  readonly id: string;
  readonly public: boolean;
  readonly fileSizeLimit: number | null;
  readonly allowedMimeTypes: readonly string[] | null;
}

function sizeOf(value: unknown): number | null | undefined {
  if (value === null) return null;
  if (typeof value === "number" && Number.isSafeInteger(value)) return value;
  if (typeof value === "string" && /^[0-9]{1,15}$/u.test(value)) return Number(value);
  return undefined;
}

function typesOf(value: unknown): readonly string[] | null | undefined {
  if (value === null) return null;
  if (Array.isArray(value) && value.every((type): type is string => typeof type === "string")) return value;
  return undefined;
}

/** The buckets in Storage's list, or undefined when the answer isn't one. */
export function bucketsOf(json: unknown): StoredBucket[] | undefined {
  if (!Array.isArray(json)) return undefined;
  const buckets: StoredBucket[] = [];
  for (const item of json) {
    if (typeof item !== "object" || item === null) return undefined;
    const row = item as Record<string, unknown>;
    const size = sizeOf(row["file_size_limit"] ?? null);
    const types = typesOf(row["allowed_mime_types"] ?? null);
    if (
      typeof row["id"] !== "string" ||
      typeof row["public"] !== "boolean" ||
      size === undefined ||
      types === undefined
    )
      return undefined;
    buckets.push({ id: row["id"], public: row["public"], fileSizeLimit: size, allowedMimeTypes: types });
  }
  return buckets;
}

const sameTypes = (want: readonly string[], have: readonly string[] | null) =>
  have !== null && [...want].sort().join(",") === [...have].sort().join(",");

/** How a bucket differs from its settings, in words; empty when it is as wanted. */
export function differences(spec: BucketSpec, stored: StoredBucket): string[] {
  const found: string[] = [];
  if (stored.public !== spec.public) found.push(stored.public ? "it is public" : "it isn't public");
  if (stored.fileSizeLimit !== spec.fileSizeLimit) found.push("its size limit");
  if (!sameTypes(spec.allowedMimeTypes, stored.allowedMimeTypes)) found.push("its types");
  return found;
}

const plural = (count: number, one: string, many: string) => `${String(count)} ${count === 1 ? one : many}`;

/** What is wrong with Storage's buckets: one of ours missing or different, or a bucket that isn't ours. */
export function bucketProblems(buckets: readonly StoredBucket[]): string[] {
  const problems: string[] = [];
  for (const spec of BUCKETS) {
    const stored = buckets.find((bucket) => bucket.id === spec.id);
    if (stored === undefined) problems.push(`${spec.id} isn't there`);
    else {
      const found = differences(spec, stored);
      if (found.length > 0) problems.push(`${spec.id} differs: ${found.join(", ")}`);
    }
  }
  const others = buckets.filter((bucket) => !BUCKETS.some((spec) => spec.id === bucket.id));
  if (others.length > 0) {
    const open = others.filter((bucket) => bucket.public).length;
    problems.push(
      `${plural(others.length, "other bucket is", "other buckets are")} there, which ops storage doesn't make${open > 0 ? ` (${String(open)} public)` : ""}`,
    );
  }
  return problems;
}

const settingsOf = (spec: BucketSpec) =>
  `${spec.public ? "public" : "private"}, at most ${String(spec.fileSizeLimit)} bytes, ${spec.allowedMimeTypes.join(", ")}`;

/** The buckets, through Storage's API with the secret key: its first answer on `dev` is ADR-038's check. */
export async function listBuckets(fetcher: typeof fetch, ref: string, key: string): Promise<StoredBucket[]> {
  const reply = await askStorage(fetcher, `${storageBase(ref)}/bucket`, { headers: keyHeaders(key) });
  if (reply === undefined)
    throw new OpsError("storage: Storage didn't answer its list of buckets, so nothing was made");
  if (reply.status !== 200) {
    throw new OpsError(
      `storage: Storage answered HTTP ${String(reply.status)} to the secret key's list of buckets, so nothing was made (if it refuses secret keys, ADR-038 says what stands in)`,
    );
  }
  const buckets = bucketsOf(reply.json);
  if (buckets === undefined)
    throw new OpsError("storage: Storage's answer isn't a list of buckets, so nothing was made");
  return buckets;
}

async function sendSettings(fetcher: typeof fetch, url: string, method: "POST" | "PUT", key: string, spec: BucketSpec) {
  const reply = await askStorage(fetcher, url, {
    method,
    headers: { ...keyHeaders(key), "content-type": "application/json" },
    body: JSON.stringify({
      id: spec.id,
      name: spec.id,
      public: spec.public,
      file_size_limit: spec.fileSizeLimit,
      allowed_mime_types: spec.allowedMimeTypes,
    }),
  });
  if (reply === undefined) throw new OpsError(`storage: Storage didn't answer for ${spec.id}`);
  if (reply.status !== 200) throw new OpsError(`storage: Storage answered HTTP ${String(reply.status)} for ${spec.id}`);
}

/**
 * Makes each of the API's buckets that is missing, and puts back the settings of one that differs,
 * then lists them again: both as wanted and no other bucket, or an OpsError that says what is wrong.
 */
export async function putBuckets(
  fetcher: typeof fetch,
  ref: string,
  key: string,
  say: (line: string) => void,
): Promise<void> {
  const base = storageBase(ref);
  const before = await listBuckets(fetcher, ref, key);
  for (const spec of BUCKETS) {
    const stored = before.find((bucket) => bucket.id === spec.id);
    if (stored === undefined) {
      await sendSettings(fetcher, `${base}/bucket`, "POST", key, spec);
      say(`storage: made ${spec.id} (${settingsOf(spec)})`);
      continue;
    }
    const found = differences(spec, stored);
    if (found.length === 0) {
      say(`storage: ${spec.id} is as wanted (${settingsOf(spec)})`);
      continue;
    }
    await sendSettings(fetcher, `${base}/bucket/${spec.id}`, "PUT", key, spec);
    say(`storage: put ${spec.id}'s settings back (${found.join(", ")}): ${settingsOf(spec)}`);
  }
  const problems = bucketProblems(await listBuckets(fetcher, ref, key));
  if (problems.length > 0) throw new OpsError(`storage: after the changes, ${problems.join("; ")}`);
}
