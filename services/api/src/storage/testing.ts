// An in-memory Storage for the tests (docs/plans/stage-1-uploads.md section 2): it keeps objects by
// bucket and path, signs upload and read URLs at an address no real host has (`storage.invalid`, so the leak
// scanner can find one anywhere it shouldn't be), plays the phone's `PUT` at such a URL, records every
// call, and fails on demand.

import { randomInt } from "node:crypto";
import {
  publicOnly,
  StorageFault,
  type StorageAdapter,
  type StorageFaultKind,
  type StorageOperation,
} from "./supabase.ts";

/** The fake's address: `.invalid` never resolves (RFC 6761). */
export const FAKE_STORAGE_BASE = "https://storage.invalid/storage/v1";

export interface StoredObject {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  readonly cacheControl: string;
}

export interface FakeCall {
  readonly operation: StorageOperation;
  readonly bucket: string;
  readonly paths: readonly string[];
}

export interface FakeStorage extends StorageAdapter {
  readonly calls: FakeCall[];
  /** Objects by `<bucket>/<path>`. */
  readonly objects: Map<string, StoredObject>;
  /**
   * The phone's `PUT` at a signed upload URL, as Storage takes it: refused (false) for a URL the fake
   * didn't sign, or when the object is already there (a signed upload never overwrites).
   */
  arrive(url: string, bytes: Uint8Array, contentType: string, cacheControl?: string): boolean;
  /** What a signed read URL the fake made reads, and for how long; undefined for any other URL. */
  readSigned(url: string): { readonly name: string; readonly seconds: number } | undefined;
  /** The next `times` calls of `operation` fail with `kind`. */
  failNext(operation: StorageOperation, kind: StorageFaultKind, times?: number): void;
  /**
   * Awaited before every call, so a test can look at the database then: what another connection
   * sees is what was committed before the call (T24).
   */
  beforeCall: (() => void | Promise<void>) | undefined;
}

/**
 * A signed URL's token, in letters q to z alone: the privacy world's planted names are letters a to p, and its
 * codes, numbers, budgets and prices are digits (tests/src/privacy/world.ts), so a token never holds one by chance,
 * however many URLs a run signs. It had digits 0 to 5 too, which could make a price, eight digits of 1 to 5: that read
 * as a leak, in an answer where nothing else could hold one (`ci` run 53288153962, its first attempt).
 */
function fakeToken(): string {
  const alphabet = "qrstuvwxyz";
  return Array.from({ length: 48 }, () => alphabet[randomInt(alphabet.length)] ?? "").join("");
}

/**
 * The fake, with `objects` as its store when given: a Map of the test's own that may see objects another
 * process put (the privacy matrix's parts, each with its own world, read one another's in Studio's queues).
 */
export function fakeStorage(options: { readonly objects?: Map<string, StoredObject> } = {}): FakeStorage {
  const objects = options.objects ?? new Map<string, StoredObject>();
  const calls: FakeCall[] = [];
  const tokens = new Map<string, string>();
  const reads = new Map<string, { readonly name: string; readonly seconds: number }>();
  const failures: { operation: StorageOperation; kind: StorageFaultKind }[] = [];

  const enter = async (fake: FakeStorage, operation: StorageOperation, bucket: string, paths: readonly string[]) => {
    await fake.beforeCall?.();
    calls.push({ operation, bucket, paths: [...paths] });
    const index = failures.findIndex((failure) => failure.operation === operation);
    if (index >= 0) {
      const [failure] = failures.splice(index, 1);
      if (failure)
        throw new StorageFault(operation, failure.kind, { refused: 400, exists: 409, unavailable: 503 }[failure.kind]);
    }
  };

  const fake: FakeStorage = {
    calls,
    objects,
    beforeCall: undefined,

    async signUpload(bucket, path) {
      await enter(fake, "sign_upload", bucket, [path]);
      // As Storage: a signed upload never replaces an object, so it isn't signed for one already there.
      if (objects.has(`${bucket}/${path}`)) throw new StorageFault("sign_upload", "exists", 409);
      const token = fakeToken();
      tokens.set(token, `${bucket}/${path}`);
      return `${FAKE_STORAGE_BASE}/object/upload/sign/${bucket}/${path}?token=${token}`;
    },

    async signReads(bucket, paths, seconds) {
      // As the adapter: nothing to sign asks Storage nothing.
      if (paths.length === 0) return new Map();
      await enter(fake, "sign_read", bucket, paths);
      const signed = new Map<string, string>();
      for (const path of paths) {
        // As Storage: an object that isn't there isn't signed.
        if (!objects.has(`${bucket}/${path}`)) throw new StorageFault("sign_read", "refused", 400);
        const token = fakeToken();
        reads.set(token, { name: `${bucket}/${path}`, seconds });
        signed.set(path, `${FAKE_STORAGE_BASE}/object/sign/${bucket}/${path}?token=${token}`);
      }
      return signed;
    },

    async read(bucket, path, maxBytes) {
      await enter(fake, "read", bucket, [path]);
      const object = objects.get(`${bucket}/${path}`);
      if (!object) return { kind: "absent" };
      if (object.bytes.length > maxBytes) return { kind: "too_large" };
      return { kind: "found", bytes: object.bytes };
    },

    async put(bucket, path, bytes, options) {
      await enter(fake, "put", bucket, [path]);
      const name = `${bucket}/${path}`;
      if (objects.has(name) && !options.upsert) throw new StorageFault("put", "exists", 409);
      objects.set(name, { bytes, contentType: options.contentType, cacheControl: options.cacheControl });
    },

    async remove(bucket, paths) {
      await enter(fake, "remove", bucket, paths);
      for (const path of paths) objects.delete(`${bucket}/${path}`);
    },

    arrive(url, bytes, contentType, cacheControl = "no-store") {
      const parsed = new URL(url);
      const token = parsed.searchParams.get("token");
      const name = token === null ? undefined : tokens.get(token);
      if (name === undefined || !parsed.pathname.endsWith(`/object/upload/sign/${name}`) || objects.has(name)) {
        return false;
      }
      objects.set(name, { bytes, contentType, cacheControl });
      return true;
    },

    readSigned(url) {
      const parsed = new URL(url);
      const token = parsed.searchParams.get("token");
      const read = token === null ? undefined : reads.get(token);
      return read !== undefined && parsed.pathname.endsWith(`/object/sign/${read.name}`) ? read : undefined;
    },

    publicUrl(bucket, path) {
      return `${FAKE_STORAGE_BASE}/object/public/${publicOnly(bucket)}/${path}`;
    },

    failNext(operation, kind, times = 1) {
      for (let index = 0; index < times; index += 1) failures.push({ operation, kind });
    },
  };
  return fake;
}
