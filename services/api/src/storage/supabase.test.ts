import { describe, expect, it } from "vitest";
import { readStorageConfig } from "./config.ts";
import { asAttachment, isNotFound, StorageFault, supabaseStorage } from "./supabase.ts";
import { fakeStorage } from "./testing.ts";

const KEY = "sb_secret_AbCdEf0123456789_xyz";
const BASE = "https://abcdefghijklmnopqrst.supabase.co/storage/v1";
const TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJ1cmwiOiJ4In0.c2lnbmF0dXJl";

interface Seen {
  readonly url: string;
  readonly init: RequestInit;
}

/** A fetch that records each call and answers from `answer`. */
function recording(answer: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const seen: Seen[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    seen.push({ url, init: init ?? {} });
    return answer(url, init ?? {});
  }) as typeof fetch;
  return { seen, fetcher };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const storageError = (statusCode: string, error: string) => json(400, { statusCode, error, message: "x" });

function headersOf(init: RequestInit): Record<string, string> {
  return init.headers as Record<string, string>;
}

describe("the storage configuration", () => {
  it("takes the project's address and a secret key", () => {
    expect(
      readStorageConfig({ SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co", SUPABASE_SECRET_KEY: KEY }),
    ).toEqual({ base: BASE, secretKey: KEY });
  });

  it.each([
    [{ SUPABASE_SECRET_KEY: KEY }, "SUPABASE_URL"],
    [{ SUPABASE_URL: "http://abcdefghijklmnopqrst.supabase.co", SUPABASE_SECRET_KEY: KEY }, "SUPABASE_URL"],
    [{ SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co.evil.test", SUPABASE_SECRET_KEY: KEY }, "SUPABASE_URL"],
    [{ SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co" }, "SUPABASE_SECRET_KEY"],
    [
      { SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co", SUPABASE_SECRET_KEY: "eyJhbGciOi.legacy.key" },
      "SUPABASE_SECRET_KEY",
    ],
    [
      {
        SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
        SUPABASE_SECRET_KEY: "sb_publishable_AbCdEf0123456789",
      },
      "SUPABASE_SECRET_KEY",
    ],
  ])("refuses %j, naming %s and quoting nothing", (env, name) => {
    let message = "";
    try {
      readStorageConfig(env);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain(name);
    for (const value of Object.values(env)) expect(message).not.toContain(value);
  });
});

describe("the Supabase storage adapter", () => {
  it("signs an upload with the key in apikey and Authorization, never overwriting, following no redirect", async () => {
    const { seen, fetcher } = recording(() =>
      json(200, { url: `/object/upload/sign/monbro-private/pending/upl_x?token=${TOKEN}`, token: TOKEN }),
    );
    const url = await supabaseStorage({ base: BASE, secretKey: KEY }, fetcher).signUpload(
      "monbro-private",
      "pending/upl_x",
    );
    expect(url).toBe(`${BASE}/object/upload/sign/monbro-private/pending/upl_x?token=${TOKEN}`);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(`${BASE}/object/upload/sign/monbro-private/pending/upl_x`);
    expect(seen[0]?.init.method).toBe("POST");
    expect(seen[0]?.init.redirect).toBe("error");
    expect(headersOf(seen[0]?.init ?? {})).toEqual({
      apikey: KEY,
      authorization: `Bearer ${KEY}`,
      "x-upsert": "false",
    });
  });

  it("refuses a signed answer for another object, or without its token", async () => {
    for (const url of [
      `/object/upload/sign/monbro-private/pending/upl_other?token=${TOKEN}`,
      "/object/upload/sign/monbro-private/pending/upl_x?",
      "https://elsewhere.test/object/upload/sign/monbro-private/pending/upl_x?token=t",
    ]) {
      const { fetcher } = recording(() => json(200, { url }));
      await expect(
        supabaseStorage({ base: BASE, secretKey: KEY }, fetcher).signUpload("monbro-private", "pending/upl_x"),
      ).rejects.toMatchObject({ operation: "sign_upload", kind: "unavailable" });
    }
  });

  it("signs reads of several objects in one call, with the key, for the seconds asked, following no redirect", async () => {
    const { seen, fetcher } = recording(() =>
      json(200, [
        { error: null, path: "checked/upl_b", signedURL: `/object/sign/monbro-private/checked/upl_b?token=${TOKEN}` },
        { error: null, path: "checked/upl_a", signedURL: `/object/sign/monbro-private/checked/upl_a?token=${TOKEN}` },
      ]),
    );
    const signed = await supabaseStorage({ base: BASE, secretKey: KEY }, fetcher).signReads(
      "monbro-private",
      ["checked/upl_a", "checked/upl_b", "checked/upl_a"],
      3600,
    );
    expect([...signed.entries()]).toEqual([
      ["checked/upl_b", `${BASE}/object/sign/monbro-private/checked/upl_b?token=${TOKEN}`],
      ["checked/upl_a", `${BASE}/object/sign/monbro-private/checked/upl_a?token=${TOKEN}`],
    ]);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(`${BASE}/object/sign/monbro-private`);
    expect(seen[0]?.init.method).toBe("POST");
    expect(seen[0]?.init.redirect).toBe("error");
    expect(headersOf(seen[0]?.init ?? {})).toEqual({
      apikey: KEY,
      authorization: `Bearer ${KEY}`,
      "content-type": "application/json",
    });
    expect(JSON.parse(seen[0]?.init.body as string)).toEqual({
      expiresIn: 3600,
      paths: ["checked/upl_a", "checked/upl_b"],
    });
  });

  it("signs a long list's reads in calls of at most 250, and fails whole when one does", async () => {
    const paths = Array.from({ length: 501 }, (_, index) => `checked/upl_${String(index)}`);
    const asked: string[][] = [];
    const storage = (fails: boolean) =>
      supabaseStorage({ base: BASE, secretKey: KEY }, (_url, init) => {
        const { paths: some } = JSON.parse((init as { body: string }).body) as { paths: string[] };
        asked.push(some);
        if (fails && some.length === 1) return Promise.resolve(json(400, { statusCode: "404", error: "not_found" }));
        const answer = some.map((path) => ({
          error: null,
          path,
          signedURL: `/object/sign/monbro-private/${path}?token=${TOKEN}`,
        }));
        return Promise.resolve(json(200, answer));
      });
    const signed = await storage(false).signReads("monbro-private", paths, 3600);
    expect(asked.map((some) => some.length)).toEqual([250, 250, 1]);
    expect([...signed.keys()]).toEqual(paths);
    await expect(storage(true).signReads("monbro-private", paths, 3600)).rejects.toMatchObject({
      operation: "sign_read",
    });
  });

  it("asks Storage nothing when there's nothing to sign", async () => {
    const { seen, fetcher } = recording(() => json(200, []));
    expect(
      (await supabaseStorage({ base: BASE, secretKey: KEY }, fetcher).signReads("monbro-private", [], 60)).size,
    ).toBe(0);
    expect(seen).toHaveLength(0);
  });

  it("refuses a read Storage couldn't sign, and a signed answer for another object, without its token, or short", async () => {
    const sign = (answer: unknown) =>
      supabaseStorage({ base: BASE, secretKey: KEY }, recording(() => json(200, answer)).fetcher).signReads(
        "monbro-private",
        ["checked/upl_x"],
        300,
      );
    // An object that isn't there: Storage names it with an error and no URL.
    await expect(
      sign([{ error: "Either the object does not exist", path: "checked/upl_x", signedURL: null }]),
    ).rejects.toMatchObject({ operation: "sign_read", kind: "refused" });
    for (const answer of [
      [
        {
          error: null,
          path: "checked/upl_x",
          signedURL: `/object/sign/monbro-private/checked/upl_other?token=${TOKEN}`,
        },
      ],
      [{ error: null, path: "checked/upl_x", signedURL: "/object/sign/monbro-private/checked/upl_x?" }],
      [
        {
          error: null,
          path: "checked/upl_x",
          signedURL: `/object/upload/sign/monbro-private/checked/upl_x?token=${TOKEN}`,
        },
      ],
      [
        {
          error: null,
          path: "checked/upl_other",
          signedURL: `/object/sign/monbro-private/checked/upl_other?token=${TOKEN}`,
        },
      ],
      [],
      { signedURL: `/object/sign/monbro-private/checked/upl_x?token=${TOKEN}` },
    ]) {
      await expect(sign(answer), JSON.stringify(answer)).rejects.toMatchObject({
        operation: "sign_read",
        kind: "unavailable",
      });
    }
    await expect(
      supabaseStorage(
        { base: BASE, secretKey: KEY },
        recording(() => storageError("403", "Unauthorized")).fetcher,
      ).signReads("monbro-private", ["checked/upl_x"], 300),
    ).rejects.toMatchObject({ operation: "sign_read", kind: "refused" });
  });

  it("names a signed read URL's download, so Storage serves it as an attachment under that name", () => {
    expect(asAttachment(`${BASE}/object/sign/monbro-private/checked/upl_x?token=${TOKEN}`, "upl_x.pdf")).toBe(
      `${BASE}/object/sign/monbro-private/checked/upl_x?token=${TOKEN}&download=upl_x.pdf`,
    );
    expect(asAttachment(`${BASE}/object/sign/b/p?token=t`, "a b&c.pdf")).toBe(
      `${BASE}/object/sign/b/p?token=t&download=a%20b%26c.pdf`,
    );
  });

  it("names a public object's address with no call to Storage, and no other bucket's (ADR-046)", () => {
    const { seen, fetcher } = recording(() => json(500, {}));
    const storage = supabaseStorage({ base: BASE, secretKey: KEY }, fetcher);
    expect(storage.publicUrl("monbro-public", "catalog/img_x/1/160.jpg")).toBe(
      `${BASE}/object/public/monbro-public/catalog/img_x/1/160.jpg`,
    );
    expect(seen).toEqual([]);
    for (const adapter of [storage, fakeStorage()]) {
      expect(() => adapter.publicUrl("monbro-private", "checked/upl_x")).toThrow(/only ever the public bucket's/u);
    }
  });

  it("reads an object's bytes, and an absent one as absent", async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const { seen, fetcher } = recording((url) =>
      url.endsWith("/upl_here") ? new Response(bytes, { status: 200 }) : storageError("404", "not_found"),
    );
    const storage = supabaseStorage({ base: BASE, secretKey: KEY }, fetcher);
    expect(await storage.read("monbro-private", "pending/upl_here", 10)).toEqual({ kind: "found", bytes });
    expect(await storage.read("monbro-private", "pending/upl_gone", 10)).toEqual({ kind: "absent" });
    expect(seen[0]?.url).toBe(`${BASE}/object/authenticated/monbro-private/pending/upl_here`);
    expect(headersOf(seen[0]?.init ?? {})).toEqual({ apikey: KEY, authorization: `Bearer ${KEY}` });
  });

  it("stops reading an object past the most asked for", async () => {
    const { fetcher } = recording(() => new Response(new Uint8Array(70_000), { status: 200 }));
    const storage = supabaseStorage({ base: BASE, secretKey: KEY }, fetcher);
    expect(await storage.read("monbro-private", "pending/upl_x", 69_999)).toEqual({ kind: "too_large" });
    expect((await storage.read("monbro-private", "pending/upl_x", 70_000)).kind).toBe("found");
    const small = recording(() => new Response(new Uint8Array(11), { status: 200 }));
    expect(await supabaseStorage({ base: BASE, secretKey: KEY }, small.fetcher).read("b", "p", 10)).toEqual({
      kind: "too_large",
    });
  });

  it("reads a long answer that isn't the object as a failure, never as a file too large", async () => {
    // A proxy's or a server's error page, longer than any of Storage's own answers.
    const page = new Uint8Array(200_000).fill(0x20);
    for (const status of [200, 404, 502]) {
      const { fetcher } = recording(() => new Response(page, { status }));
      const read = supabaseStorage({ base: BASE, secretKey: KEY }, fetcher).read("b", "p", 10_000_001);
      if (status === 200) await expect(read).resolves.toMatchObject({ kind: "found" });
      else await expect(read).rejects.toMatchObject({ operation: "read", kind: "unavailable" });
    }
    const small = recording(() => new Response(page, { status: 503 }));
    await expect(
      supabaseStorage({ base: BASE, secretKey: KEY }, small.fetcher).read("b", "p", 10),
    ).rejects.toMatchObject({
      kind: "unavailable",
    });
  });

  it("puts an object with its type, its Cache-Control and whether it may replace one", async () => {
    const { seen, fetcher } = recording(() => json(200, { Key: "monbro-private/checked/upl_x" }));
    await supabaseStorage({ base: BASE, secretKey: KEY }, fetcher).put(
      "monbro-private",
      "checked/upl_x",
      new Uint8Array([9]),
      {
        contentType: "image/jpeg",
        cacheControl: "no-store",
        upsert: true,
      },
    );
    expect(seen[0]?.url).toBe(`${BASE}/object/monbro-private/checked/upl_x`);
    expect(seen[0]?.init.method).toBe("POST");
    expect(seen[0]?.init.redirect).toBe("error");
    expect(headersOf(seen[0]?.init ?? {})).toEqual({
      apikey: KEY,
      authorization: `Bearer ${KEY}`,
      "content-type": "image/jpeg",
      "cache-control": "no-store",
      "x-upsert": "true",
    });
  });

  it("removes objects by their paths, in the bucket's own call", async () => {
    const { seen, fetcher } = recording(() => json(200, []));
    const storage = supabaseStorage({ base: BASE, secretKey: KEY }, fetcher);
    await storage.remove("monbro-private", ["pending/upl_x"]);
    await storage.remove("monbro-private", []);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(`${BASE}/object/monbro-private`);
    expect(seen[0]?.init.method).toBe("DELETE");
    expect(seen[0]?.init.body).toBe(JSON.stringify({ prefixes: ["pending/upl_x"] }));
  });

  it("reads a removal's answer listing every object it removed, a few hundred bytes each, past 64 KB", async () => {
    // As Storage answers: each removed object's row.
    const row = (index: number) => ({
      name: `checked/upl_${String(index).padStart(22, "x")}`,
      bucket_id: "monbro-private",
      owner: null,
      owner_id: null,
      id: "4a5b6c7d-0000-4000-8000-000000000000",
      version: "9a8b7c6d-0000-4000-8000-000000000000",
      updated_at: "2026-12-10T12:00:00.000Z",
      created_at: "2026-12-09T12:00:00.000Z",
      last_accessed_at: "2026-12-09T12:00:00.000Z",
      metadata: {
        eTag: '"0123456789abcdef0123456789abcdef"',
        size: 98000,
        mimetype: "image/jpeg",
        cacheControl: "no-store",
        lastModified: "2026-12-09T12:00:00.000Z",
        contentLength: 98000,
        httpStatusCode: 200,
      },
      user_metadata: {},
    });
    const paths = Array.from({ length: 400 }, (_, index) => `checked/upl_${String(index).padStart(22, "x")}`);
    const answer = paths.map((_, index) => row(index));
    expect(JSON.stringify(answer).length).toBeGreaterThan(64 * 1024);
    const { fetcher } = recording(() => json(200, answer));
    await expect(
      supabaseStorage({ base: BASE, secretKey: KEY }, fetcher).remove("monbro-private", paths),
    ).resolves.toBe(undefined);
    // Past what that many objects could take (and 64 KB at least), it isn't Storage's answer.
    const larger = recording(() => new Response("x".repeat(64 * 1024 + 1), { status: 200 }));
    await expect(
      supabaseStorage({ base: BASE, secretKey: KEY }, larger.fetcher).remove("monbro-private", paths.slice(0, 2)),
    ).rejects.toThrow(new StorageFault("remove", "unavailable"));
  });

  it('tells Storage\'s refusal and its "exists" from a passing failure, by the status Storage meant', async () => {
    const cases: [Response | Error, string][] = [
      [storageError("403", "Unauthorized"), "refused"],
      [storageError("400", "InvalidRequest"), "refused"],
      [storageError("409", "Duplicate"), "exists"],
      [json(409, { statusCode: "409", error: "Duplicate" }), "exists"],
      [storageError("429", "too_many_requests"), "unavailable"],
      [storageError("544", "DatabaseTimeout"), "unavailable"],
      [storageError("500", "internal"), "unavailable"],
      [json(401, { message: "Invalid API key" }), "unavailable"],
      [json(403, { message: "a proxy" }), "unavailable"],
      [json(429, { statusCode: "429" }), "unavailable"],
      [json(503, { statusCode: "503" }), "unavailable"],
      [new TypeError("fetch failed: redirect"), "unavailable"],
    ];
    for (const [answer, kind] of cases) {
      const { fetcher } = recording(() => {
        if (answer instanceof Error) throw answer;
        return answer.clone();
      });
      const put = supabaseStorage({ base: BASE, secretKey: KEY }, fetcher).put("b", "p", new Uint8Array(), {
        contentType: "image/png",
        cacheControl: "no-store",
        upsert: false,
      });
      await expect(put).rejects.toMatchObject({ kind });
    }
  });

  it("names the operation and the status in a failure, never a URL, a path, a token or the key", async () => {
    const { fetcher } = recording(() => storageError("403", `denied ${TOKEN} monbro-private/pending/upl_secret`));
    let caught: unknown;
    try {
      await supabaseStorage({ base: BASE, secretKey: KEY }, fetcher).read("monbro-private", "pending/upl_secret", 10);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(StorageFault);
    const text = `${(caught as Error).message} ${JSON.stringify(caught)}`;
    expect(text).toContain("read refused (HTTP 400)");
    for (const secret of [KEY, TOKEN, "upl_secret", BASE, "supabase.co"]) expect(text).not.toContain(secret);
  });

  it("reads Storage's not-found in either form, and a bare 404 as nothing of Storage's", () => {
    expect(isNotFound(404, { statusCode: "404", error: "not_found" })).toBe(true);
    expect(isNotFound(404, undefined)).toBe(false);
    expect(isNotFound(404, { message: "Not Found" })).toBe(false);
    expect(isNotFound(400, { statusCode: "404" })).toBe(true);
    expect(isNotFound(400, { statusCode: 404 })).toBe(true);
    expect(isNotFound(400, { statusCode: "403" })).toBe(false);
    expect(isNotFound(400, undefined)).toBe(false);
  });
});
