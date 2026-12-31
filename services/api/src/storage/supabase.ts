// The storage adapter (docs/TECH-DESIGN.md section 6, "Adapters"; ADR-010, ADR-038; T14, T15, T57;
// docs/plans/stage-1-uploads.md, stage-1-verification.md). The API signs upload URLs and short-lived
// read URLs with it; the worker reads, puts and removes objects with it. It speaks Storage's REST API with the Supabase secret key, as supabase-js
// sends a key that is no JWT (`apikey`, and the same key in `Authorization`), at the endpoints
// `tools/ops` already uses on `dev` (tools/ops/src/supabase-probe.ts `storageChecks`).
//
// Every call follows no redirect, so the key never reaches another host, and has a time limit and a
// body limit. A failure is a `StorageFault` naming the operation and its kind, never a URL, a token,
// a key or an object's path (T13, T57): a log line or an error can carry it as it is.

import { PUBLIC_BUCKET } from "./buckets.ts";

export type StorageOperation = "sign_upload" | "sign_read" | "read" | "put" | "remove";

/**
 * - `refused`: Storage answered a refusal (a 4xx that isn't "not found" or "exists"): the request or
 *   the key is wrong, and asking again won't change it;
 * - `exists`: the object is already there, and the call may not replace it (Storage's 409);
 * - `unavailable`: no answer in time, a server error, a limit (429), a redirect, or an answer that
 *   isn't Storage's: asking again later may work.
 */
export type StorageFaultKind = "refused" | "exists" | "unavailable";

export class StorageFault extends Error {
  readonly operation: StorageOperation;
  readonly kind: StorageFaultKind;
  readonly status: number | undefined;
  constructor(operation: StorageOperation, kind: StorageFaultKind, status?: number) {
    super(`storage: ${operation} ${kind}${status === undefined ? "" : ` (HTTP ${String(status)})`}`);
    this.name = "StorageFault";
    this.operation = operation;
    this.kind = kind;
    this.status = status;
  }
}

export type ReadResult =
  | { readonly kind: "found"; readonly bytes: Uint8Array }
  | { readonly kind: "absent" }
  /** The object is larger than the most the caller would read. */
  | { readonly kind: "too_large" };

export interface StorageAdapter {
  /** A signed URL for one `PUT` of the object at `path` in `bucket`; it never overwrites one (ADR-010). */
  signUpload(bucket: string, path: string): Promise<string>;
  /**
   * Signed read URLs for the objects at `paths` in `bucket`, by path, each working for `seconds`
   * (ADR-010: short-lived, issued after the API's own check), in one call. Never stored or logged.
   */
  signReads(bucket: string, paths: readonly string[], seconds: number): Promise<Map<string, string>>;
  /** The object's bytes, up to `maxBytes`; `absent` when there's none. */
  read(bucket: string, path: string, maxBytes: number): Promise<ReadResult>;
  /** Puts the object; `upsert` replaces one already there (the worker's own copy, on a retry). */
  put(
    bucket: string,
    path: string,
    bytes: Uint8Array,
    options: { readonly contentType: string; readonly cacheControl: string; readonly upsert: boolean },
  ): Promise<void>;
  /** Removes the objects; one already gone is fine. */
  remove(bucket: string, paths: readonly string[]): Promise<void>;
  /**
   * The address anyone reads an object of a public bucket at, past row-level security: the
   * environment's storage host alone (ADR-010, ADR-046). No call to Storage; any other bucket than the
   * public one throws, so a private object's path never becomes an address.
   */
  publicUrl(bucket: string, path: string): string;
}

/** `bucket`, when it's the public one; any other throws (`publicUrl`). */
export function publicOnly(bucket: string): string {
  if (bucket !== PUBLIC_BUCKET.id) throw new Error("storage: a public address is only ever the public bucket's");
  return bucket;
}

const TIMEOUT_MS = 30_000;
/** The most of an answer read that isn't an object's bytes: Storage's JSON answers are small. */
const MAX_ANSWER_BYTES = 64 * 1024;

interface Answer {
  readonly status: number;
  readonly bytes: Uint8Array;
  readonly json: unknown;
}

/** The body, up to `limit` bytes; undefined past it (the rest is cancelled). */
async function bodyOf(response: Response, limit: number): Promise<Uint8Array | undefined> {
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
    total += read.value.length;
    if (total > limit) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(read.value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return bytes;
}

function jsonOf(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    return undefined;
  }
}

function field(value: unknown, name: string): unknown {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)[name]
    : undefined;
}

/**
 * The status Storage meant. It renders its own errors as JSON with a `statusCode`, and some versions
 * answer HTTP 400 with the real status there instead (supabase/storage's error renderer: "400" with
 * `statusCode` "404" for a missing object, "409" for one already there, "429" or "544" for a limit or a
 * time out). Undefined for an answer that isn't Storage's: no `statusCode` at all.
 */
function storagesStatus(status: number, json: unknown): number | undefined {
  const code = field(json, "statusCode");
  if (code === undefined) return undefined;
  const meant = Number(code);
  return status === 400 && Number.isInteger(meant) && meant >= 400 && meant <= 599 ? meant : status;
}

/**
 * Storage's own "not found", with its `statusCode` of 404 (as HTTP 404 or 400). A bare 404 came from
 * something in between, a wrong address perhaps, and says nothing of the object.
 */
export function isNotFound(status: number, json: unknown): boolean {
  return storagesStatus(status, json) === 404;
}

/** Storage's refusal, its "exists", or a passing fault, for an answer that isn't the one wanted. */
function faultOf(operation: StorageOperation, status: number, json: unknown): StorageFault {
  const meant = storagesStatus(status, json);
  // A 4xx without Storage's own `statusCode` came from something in between; a server error, a limit
  // or Storage's own time out (544) is worth asking again.
  if (meant === undefined || meant >= 500 || meant === 429) return new StorageFault(operation, "unavailable", status);
  if (meant === 409) return new StorageFault(operation, "exists", status);
  return new StorageFault(operation, "refused", status);
}

/**
 * A signed read URL that Storage serves as an attachment named `name` (its `download` parameter, after
 * the token, as supabase-js adds it): the browser saves the file and never shows it in a page.
 */
export function asAttachment(url: string, name: string): string {
  return `${url}&download=${encodeURIComponent(name)}`;
}

/** The most of a batch of read signatures read: a few hundred bytes a URL. */
const MAX_SIGNED_BYTES = 1_000_000;
/** The most read signatures asked for in one call: a long list's page needs several hundred. */
const SIGNED_AT_ONCE = 250;
/**
 * The most of a removal's answer read, for each path: Storage answers every object it removed with its
 * row (its name, ids, version, times and metadata), several hundred bytes each.
 */
const REMOVED_BYTES_EACH = 4096;

/** The object's path in Storage's URLs, each segment escaped (an id holds only `[A-Za-z0-9_-]`). */
function objectPath(bucket: string, path: string): string {
  return [bucket, ...path.split("/")].map((segment) => encodeURIComponent(segment)).join("/");
}

/** The adapter on a Supabase project, with `fetch` passed in (the tests' recording fake). */
export function supabaseStorage(
  config: { readonly base: string; readonly secretKey: string },
  fetcher: typeof fetch = fetch,
): StorageAdapter {
  const key = { apikey: config.secretKey, authorization: `Bearer ${config.secretKey}` };

  /**
   * Asks Storage, reading the answer's body up to `limit`, chosen by its status: "object_too_large" for
   * a 200 past it (an object larger than the caller reads), "too_large" for any other answer past it.
   */
  async function ask(
    operation: StorageOperation,
    url: string,
    init: RequestInit,
    limit: (status: number) => number = () => MAX_ANSWER_BYTES,
  ): Promise<Answer | "too_large" | "object_too_large"> {
    let response: Response;
    try {
      response = await fetcher(url, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      // A network failure, the time limit or a redirect: the error's message could name the URL.
      throw new StorageFault(operation, "unavailable");
    }
    let bytes: Uint8Array | undefined;
    try {
      bytes = await bodyOf(response, limit(response.status));
    } catch {
      throw new StorageFault(operation, "unavailable", response.status);
    }
    if (bytes === undefined) return response.status === 200 ? "object_too_large" : "too_large";
    return { status: response.status, bytes, json: jsonOf(bytes) };
  }

  const answered = (operation: StorageOperation, reply: Answer | "too_large" | "object_too_large"): Answer => {
    // Only an object's read may be large; any other answer past the limit isn't Storage's.
    if (typeof reply === "string") throw new StorageFault(operation, "unavailable");
    return reply;
  };

  /** One call's read signatures, of `wanted`'s objects: all of them, or a fault. */
  async function signedAtOnce(
    bucket: string,
    wanted: ReadonlySet<string>,
    seconds: number,
  ): Promise<Map<string, string>> {
    const reply = answered(
      "sign_read",
      await ask(
        "sign_read",
        `${config.base}/object/sign/${encodeURIComponent(bucket)}`,
        {
          method: "POST",
          headers: { ...key, "content-type": "application/json" },
          body: JSON.stringify({ expiresIn: seconds, paths: [...wanted] }),
        },
        () => MAX_SIGNED_BYTES,
      ),
    );
    if (reply.status !== 200) throw faultOf("sign_read", reply.status, reply.json);
    if (!Array.isArray(reply.json)) throw new StorageFault("sign_read", "unavailable", reply.status);
    const signed = new Map<string, string>();
    for (const item of reply.json as unknown[]) {
      const path = field(item, "path");
      const url = field(item, "signedURL");
      if (typeof path !== "string" || !wanted.has(path)) continue;
      // Storage names an object it couldn't sign (one that isn't there) with an error and no URL.
      if (typeof url !== "string") throw new StorageFault("sign_read", "refused", reply.status);
      const prefix = `/object/sign/${objectPath(bucket, path)}?`;
      if (!url.startsWith(prefix) || !/[?&]token=[^&]+/u.test(url)) {
        throw new StorageFault("sign_read", "unavailable", reply.status);
      }
      signed.set(path, `${config.base}${url}`);
    }
    if (signed.size !== wanted.size) throw new StorageFault("sign_read", "unavailable", reply.status);
    return signed;
  }

  return {
    async signUpload(bucket, path) {
      const reply = answered(
        "sign_upload",
        await ask("sign_upload", `${config.base}/object/upload/sign/${objectPath(bucket, path)}`, {
          method: "POST",
          headers: { ...key, "x-upsert": "false" },
        }),
      );
      if (reply.status !== 200) throw faultOf("sign_upload", reply.status, reply.json);
      const signed = field(reply.json, "url");
      const prefix = `/object/upload/sign/${objectPath(bucket, path)}?`;
      if (typeof signed !== "string" || !signed.startsWith(prefix) || !/[?&]token=[^&]+/u.test(signed)) {
        throw new StorageFault("sign_upload", "unavailable", reply.status);
      }
      return `${config.base}${signed}`;
    },

    async signReads(bucket, paths, seconds) {
      const all = [...new Set(paths)];
      const calls: Promise<Map<string, string>>[] = [];
      for (let from = 0; from < all.length; from += SIGNED_AT_ONCE)
        calls.push(signedAtOnce(bucket, new Set(all.slice(from, from + SIGNED_AT_ONCE)), seconds));
      return new Map((await Promise.all(calls)).flatMap((signed) => [...signed]));
    },

    async read(bucket, path, maxBytes) {
      // Only an object's own bytes may be large: any other answer is read to the small limit, so a
      // long error page is a fault, never a file "too large".
      const reply = await ask(
        "read",
        `${config.base}/object/authenticated/${objectPath(bucket, path)}`,
        {
          headers: key,
        },
        (status) => (status === 200 ? maxBytes : MAX_ANSWER_BYTES),
      );
      if (reply === "too_large") throw new StorageFault("read", "unavailable");
      if (reply === "object_too_large") return { kind: "too_large" };
      if (reply.status === 200) return { kind: "found", bytes: reply.bytes };
      if (isNotFound(reply.status, reply.json)) return { kind: "absent" };
      throw faultOf("read", reply.status, reply.json);
    },

    async put(bucket, path, bytes, options) {
      const reply = answered(
        "put",
        await ask("put", `${config.base}/object/${objectPath(bucket, path)}`, {
          method: "POST",
          headers: {
            ...key,
            "content-type": options.contentType,
            "cache-control": options.cacheControl,
            "x-upsert": options.upsert ? "true" : "false",
          },
          // A copy whose buffer is a plain ArrayBuffer, as `fetch`'s body types want.
          body: new Uint8Array(bytes),
        }),
      );
      if (reply.status !== 200) throw faultOf("put", reply.status, reply.json);
    },

    async remove(bucket, paths) {
      if (paths.length === 0) return;
      const reply = answered(
        "remove",
        await ask(
          "remove",
          `${config.base}/object/${encodeURIComponent(bucket)}`,
          {
            method: "DELETE",
            headers: { ...key, "content-type": "application/json" },
            body: JSON.stringify({ prefixes: paths }),
          },
          (status) =>
            status === 200 ? Math.max(MAX_ANSWER_BYTES, REMOVED_BYTES_EACH * paths.length) : MAX_ANSWER_BYTES,
        ),
      );
      // Storage answers the list of what it removed, an empty one when nothing was there.
      if (reply.status !== 200) throw faultOf("remove", reply.status, reply.json);
    },

    publicUrl(bucket, path) {
      return `${config.base}/object/public/${objectPath(publicOnly(bucket), path)}`;
    },
  };
}
