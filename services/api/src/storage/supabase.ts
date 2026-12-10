// The storage adapter (docs/TECH-DESIGN.md section 6, "Adapters"; ADR-010, ADR-038; T14, T15, T57;
// docs/plans/stage-1-uploads.md). The API signs upload URLs with it; the worker reads, puts and
// removes objects with it. It speaks Storage's REST API with the Supabase secret key, as supabase-js
// sends a key that is no JWT (`apikey`, and the same key in `Authorization`), at the endpoints
// `tools/ops` already uses on `dev` (tools/ops/src/supabase-probe.ts `storageChecks`).
//
// Every call follows no redirect, so the key never reaches another host, and has a time limit and a
// body limit. A failure is a `StorageFault` naming the operation and its kind, never a URL, a token,
// a key or an object's path (T13, T57): a log line or an error can carry it as it is.

export type StorageOperation = "sign_upload" | "read" | "put" | "remove";

/**
 * - `refused`: Storage answered a refusal (a 4xx that isn't "not found"): the request or the key is
 *   wrong, and asking again won't change it;
 * - `unavailable`: no answer in time, a server error, a limit (429), a redirect, or an answer that
 *   isn't Storage's: asking again later may work.
 */
export type StorageFaultKind = "refused" | "unavailable";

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
 * Storage's "not found": HTTP 404, or the HTTP 400 Storage answers with its own `statusCode` "404" in
 * the body (supabase/storage's error renderer).
 */
export function isNotFound(status: number, json: unknown): boolean {
  return status === 404 || (status === 400 && String(field(json, "statusCode")) === "404");
}

/** Storage's refusal or a passing fault, for an answer that isn't the one wanted. */
function faultOf(operation: StorageOperation, status: number, json: unknown): StorageFault {
  // Storage renders its own errors as JSON with a `statusCode`; a 4xx without one came from something
  // in between, and a server error or a limit is worth asking again.
  const storages = field(json, "statusCode") !== undefined;
  if (status >= 500 || status === 429 || !storages) return new StorageFault(operation, "unavailable", status);
  return new StorageFault(operation, "refused", status);
}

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

  async function ask(
    operation: StorageOperation,
    url: string,
    init: RequestInit,
    limit = MAX_ANSWER_BYTES,
  ): Promise<Answer | "too_large"> {
    let response: Response;
    try {
      response = await fetcher(url, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      // A network failure, the time limit or a redirect: the error's message could name the URL.
      throw new StorageFault(operation, "unavailable");
    }
    let bytes: Uint8Array | undefined;
    try {
      bytes = await bodyOf(response, limit);
    } catch {
      throw new StorageFault(operation, "unavailable", response.status);
    }
    if (bytes === undefined) return "too_large";
    return { status: response.status, bytes, json: jsonOf(bytes) };
  }

  const answered = (operation: StorageOperation, reply: Answer | "too_large"): Answer => {
    // Only an object's read may be large; any other answer past the limit isn't Storage's.
    if (reply === "too_large") throw new StorageFault(operation, "unavailable");
    return reply;
  };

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

    async read(bucket, path, maxBytes) {
      const reply = await ask(
        "read",
        `${config.base}/object/authenticated/${objectPath(bucket, path)}`,
        { headers: key },
        Math.max(maxBytes, MAX_ANSWER_BYTES),
      );
      if (reply === "too_large") return { kind: "too_large" };
      if (reply.status === 200) {
        return reply.bytes.length > maxBytes ? { kind: "too_large" } : { kind: "found", bytes: reply.bytes };
      }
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
        await ask("remove", `${config.base}/object/${encodeURIComponent(bucket)}`, {
          method: "DELETE",
          headers: { ...key, "content-type": "application/json" },
          body: JSON.stringify({ prefixes: paths }),
        }),
      );
      // Storage answers the list of what it removed, an empty one when nothing was there.
      if (reply.status !== 200) throw faultOf("remove", reply.status, reply.json);
    },
  };
}
