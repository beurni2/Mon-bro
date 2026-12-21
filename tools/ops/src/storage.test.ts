// `ops storage`'s halves against a recording `fetch` (storage.ts): the key's form, what a refusal
// stops, what it makes or puts back, and what it says. run.test.ts runs the whole script.
import { BUCKETS, PRIVATE_BUCKET, PUBLIC_BUCKET } from "@monbro/api";
import { describe, expect, it } from "vitest";
import { recordingFetch, type FetchCall } from "./fakes.ts";
import {
  askStorage,
  bucketProblems,
  bucketsOf,
  differences,
  MAX_BODY_BYTES,
  putBuckets,
  secretKey,
} from "./storage.ts";

const REF = "abcdefghijklmnopqrst";
const KEY = "sb_secret_AbCdEf0123456789_xyz";
const BASE = `https://${REF}.supabase.co/storage/v1`;

/** A bucket as Storage lists it. */
const listed = (id: string, open: boolean, size: number | null, types: string[] | null) => ({
  id,
  name: id,
  owner: "",
  public: open,
  file_size_limit: size,
  allowed_mime_types: types,
  created_at: "2026-12-09T22:00:00.000Z",
  updated_at: "2026-12-09T22:00:00.000Z",
});
const asWanted = () =>
  BUCKETS.map((spec) => listed(spec.id, spec.public, spec.fileSizeLimit, [...spec.allowedMimeTypes]));

/** A Storage that lists `first`, then whatever the calls made of it; `refuse` answers a write with a status. */
function storage(first: ReturnType<typeof listed>[], refuse?: number) {
  let buckets = first.map((bucket) => ({ ...bucket }));
  return recordingFetch((call: FetchCall) => {
    if (call.method === "GET" && call.url === `${BASE}/bucket`) return { status: 200, json: buckets };
    if (refuse !== undefined) return { status: refuse, json: { statusCode: String(refuse), error: "refused" } };
    const body = JSON.parse(call.body ?? "{}") as Record<string, unknown>;
    const made = listed(
      body["id"] as string,
      body["public"] as boolean,
      body["file_size_limit"] as number,
      body["allowed_mime_types"] as string[],
    );
    if (call.method === "POST" && call.url === `${BASE}/bucket`) buckets = [...buckets, made];
    else if (call.method === "PUT")
      buckets = buckets.map((bucket) => (call.url.endsWith(`/${bucket.id}`) ? made : bucket));
    else return { status: 404, json: { statusCode: "404" } };
    return { status: 200, json: call.method === "POST" ? { name: made.id } : { message: "Successfully updated" } };
  });
}

async function put(fetcher: typeof fetch) {
  const said: string[] = [];
  let error: Error | undefined;
  try {
    await putBuckets(fetcher, REF, KEY, (line) => said.push(line));
  } catch (caught) {
    error = caught as Error;
  }
  return { said, error };
}

describe("the key", () => {
  it("is a Supabase secret key, and the refusal never quotes what it was given", () => {
    expect(secretKey(KEY)).toBe(KEY);
    for (const bad of [
      "sb_publishable_AbCdEf0123456789",
      "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.c2lnbmF0dXJlc2lnbmF0dXJl",
      "sb_secret_",
      "sb_secret_short",
      `${KEY} `,
      "sb_secret_AbCdEf0123456789\nx",
    ]) {
      expect(() => secretKey(bad), bad).toThrow(/^SUPABASE_SECRET_KEY isn't a Supabase secret key/u);
      try {
        secretKey(bad);
      } catch (error) {
        // The message names the form, `sb_secret_…`; what it was given never appears beyond that.
        if (bad.trim().length > "sb_secret_".length) expect((error as Error).message).not.toContain(bad.trim());
      }
    }
  });
});

describe("one call to Storage", () => {
  it("follows no redirect, so a key never reaches another host, and reads the body as JSON or bytes", async () => {
    const fake = recordingFetch(() => ({ status: 200, json: { ok: true } }));
    const reply = await askStorage(fake.fetch, `${BASE}/bucket`, { headers: { apikey: KEY } });
    expect(fake.calls[0]?.redirect).toBe("error");
    expect(reply?.json).toEqual({ ok: true });
    const bytes = recordingFetch(() => ({ status: 200, bytes: Uint8Array.from([1, 2, 3]) }));
    expect([...((await askStorage(bytes.fetch, `${BASE}/x`, {}))?.bytes ?? [])]).toEqual([1, 2, 3]);
  });

  it("answers nothing for a body past its limit, or no answer at all", async () => {
    const big = recordingFetch(() => ({ status: 200, bytes: new Uint8Array(MAX_BODY_BYTES + 1) }));
    expect(await askStorage(big.fetch, `${BASE}/x`, {})).toBeUndefined();
    const most = recordingFetch(() => ({ status: 200, bytes: new Uint8Array(MAX_BODY_BYTES) }));
    expect((await askStorage(most.fetch, `${BASE}/x`, {}))?.bytes.length).toBe(MAX_BODY_BYTES);
    const none = recordingFetch(() => undefined);
    expect(await askStorage(none.fetch, `${BASE}/x`, {})).toBeUndefined();
  });
});

describe("Storage's list", () => {
  it("reads the buckets, with sizes as numbers or digits and no limit as null", () => {
    expect(
      bucketsOf([listed("a", false, 10, ["image/png"]), { ...listed("b", true, null, null), file_size_limit: "20" }]),
    ).toEqual([
      { id: "a", public: false, fileSizeLimit: 10, allowedMimeTypes: ["image/png"] },
      { id: "b", public: true, fileSizeLimit: 20, allowedMimeTypes: null },
    ]);
    for (const bad of [
      undefined,
      {},
      [null],
      [{ id: 1, public: false }],
      [{ id: "a", public: "no" }],
      [{ ...listed("a", false, 1, null), file_size_limit: 1.5 }],
    ]) {
      expect(bucketsOf(bad), JSON.stringify(bad)).toBeUndefined();
    }
  });

  it("says how a bucket differs from its settings, and nothing when it doesn't", () => {
    const stored = {
      id: PRIVATE_BUCKET.id,
      public: false,
      fileSizeLimit: PRIVATE_BUCKET.fileSizeLimit,
      allowedMimeTypes: [...PRIVATE_BUCKET.allowedMimeTypes].reverse(),
    };
    expect(differences(PRIVATE_BUCKET, stored)).toEqual([]);
    expect(
      differences(PRIVATE_BUCKET, { ...stored, public: true, fileSizeLimit: null, allowedMimeTypes: null }),
    ).toEqual(["it is public", "its size limit", "its types"]);
    expect(differences(PUBLIC_BUCKET, { ...stored, id: PUBLIC_BUCKET.id })).toEqual([
      "it isn't public",
      "its size limit",
      "its types",
    ]);
    expect(
      differences(PRIVATE_BUCKET, { ...stored, allowedMimeTypes: [...PRIVATE_BUCKET.allowedMimeTypes, "text/html"] }),
    ).toEqual(["its types"]);
  });

  it("finds ours missing or different, and counts any other bucket without naming it", () => {
    expect(bucketProblems(bucketsOf(asWanted()) ?? [])).toEqual([]);
    expect(bucketProblems([])).toEqual(["monbro-private isn't there", "monbro-public isn't there"]);
    const problems = bucketProblems(
      bucketsOf([...asWanted(), listed("someones-photos", true, null, null), listed("another", false, null, null)]) ??
        [],
    );
    expect(problems).toEqual(["2 other buckets are there, which ops storage doesn't make (1 public)"]);
    expect(problems.join(" ")).not.toContain("someones-photos");
  });
});

describe("putBuckets", () => {
  it("makes both buckets when there are none, sending the key as supabase-js does", async () => {
    const fake = storage([]);
    const { said, error } = await put(fake.fetch);
    expect(error).toBeUndefined();
    expect(said).toEqual([
      "storage: made monbro-private (private, at most 10000000 bytes, image/jpeg, image/png, image/webp, application/pdf, audio/mp4)",
      "storage: made monbro-public (public, at most 2000000 bytes, image/jpeg)",
    ]);
    expect(fake.calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      `GET ${BASE}/bucket`,
      `POST ${BASE}/bucket`,
      `POST ${BASE}/bucket`,
      `GET ${BASE}/bucket`,
    ]);
    for (const call of fake.calls) {
      expect(call.headers["apikey"]).toBe(KEY);
      expect(call.headers["authorization"]).toBe(`Bearer ${KEY}`);
    }
    expect(JSON.parse(fake.calls[1]?.body ?? "")).toEqual({
      id: "monbro-private",
      name: "monbro-private",
      public: false,
      file_size_limit: 10_000_000,
      allowed_mime_types: ["image/jpeg", "image/png", "image/webp", "application/pdf", "audio/mp4"],
    });
  });

  it("puts back the settings of a bucket that differs, and says which", async () => {
    const fake = storage([
      listed(PRIVATE_BUCKET.id, true, 50_000_000, null),
      listed(PUBLIC_BUCKET.id, true, PUBLIC_BUCKET.fileSizeLimit, [...PUBLIC_BUCKET.allowedMimeTypes]),
    ]);
    const { said, error } = await put(fake.fetch);
    expect(error).toBeUndefined();
    expect(said).toEqual([
      "storage: put monbro-private's settings back (it is public, its size limit, its types): private, at most 10000000 bytes, image/jpeg, image/png, image/webp, application/pdf, audio/mp4",
      "storage: monbro-public is as wanted (public, at most 2000000 bytes, image/jpeg)",
    ]);
    expect(fake.calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      `GET ${BASE}/bucket`,
      `PUT ${BASE}/bucket/monbro-private`,
      `GET ${BASE}/bucket`,
    ]);
  });

  it("sends nothing but the two lists when both are as wanted", async () => {
    const fake = storage(asWanted());
    const { error } = await put(fake.fetch);
    expect(error).toBeUndefined();
    expect(fake.calls.map((call) => call.method)).toEqual(["GET", "GET"]);
  });

  it("makes nothing when Storage refuses the key or doesn't answer, and says the status", async () => {
    for (const [answer, message] of [
      [
        { status: 401, json: { message: "Invalid API key" } },
        /HTTP 401 to the secret key's list of buckets, so nothing was made/u,
      ],
      [{ status: 403, json: {} }, /HTTP 403/u],
      [{ status: 502, json: {} }, /HTTP 502/u],
      [{ status: 200, json: { message: "not a list" } }, /isn't a list of buckets, so nothing was made/u],
      [undefined, /didn't answer its list of buckets/u],
    ] as const) {
      const fake = recordingFetch(() => answer);
      const { said, error } = await put(fake.fetch);
      expect(error?.message).toMatch(message);
      expect(error?.message).not.toContain("Invalid API key");
      expect(said).toEqual([]);
      expect(fake.calls).toHaveLength(1);
    }
  });

  it("stops at a refused write, and when the second list still isn't right", async () => {
    const refused = await put(storage([], 409).fetch);
    expect(refused.error?.message).toBe("storage: Storage answered HTTP 409 for monbro-private");

    const stray = await put(storage([...asWanted(), listed("stray", false, null, null)]).fetch);
    expect(stray.error?.message).toBe(
      "storage: after the changes, 1 other bucket is there, which ops storage doesn't make",
    );

    // A Storage that takes the writes but changes nothing.
    const stubborn = recordingFetch((call) =>
      call.method === "GET" ? { status: 200, json: [] } : { status: 200, json: { name: "x" } },
    );
    const unchanged = await put(stubborn.fetch);
    expect(unchanged.error?.message).toBe(
      "storage: after the changes, monbro-private isn't there; monbro-public isn't there",
    );
  });
});
