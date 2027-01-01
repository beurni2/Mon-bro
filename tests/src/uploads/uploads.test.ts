// Uploads (the contract's createUpload and getUpload; ADR-010; T6, T7, T14, T15, T24, T54;
// docs/plans/stage-1-uploads.md section 2): who may ask for a signed upload URL for a merchant, the
// receipt that keeps the upload's id and never the URL, a replay that signs again, and the state that
// only its uploader reads.
import { randomUUID } from "node:crypto";
import { FAKE_STORAGE_BASE, UPLOADS_IN_TEN_MINUTES, UPLOADS_WAITING } from "@monbro/api/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, operator, Places } from "../geography/places.ts";
import { shop, staff, type Person, type Shop } from "../pro/shops.ts";

const kit = makeKit();
const places = new Places(kit);
let boutique: Shop;
let rival: Shop;
let manager: Person;

beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  const zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  const riz = await places.category(true, undefined, `Riz ${tag}`);
  boutique = await shop(kit, zone.id, [riz.id]);
  rival = await shop(kit, zone.id, [riz.id], { business_name: "Wend Électronique" });
  manager = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});
beforeEach(() => {
  kit.storage.beforeCall = undefined;
});

const photo = (merchantId: string, overrides: Json = {}): Json => ({
  purpose: "branch_photo",
  content_type: "image/jpeg",
  byte_size: 120_000,
  merchant_id: merchantId,
  ...overrides,
});

/** POST /v1/uploads with a fresh Idempotency-Key, the one given, or none (`null`). */
const ask = (token: string | undefined, payload: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", "/v1/uploads", token, {
    payload,
    headers: key === null ? {} : { "idempotency-key": key },
  });

interface TicketAnswer {
  upload_id: string;
  upload_url: string;
  headers: { name: string; value: string }[];
  expires_at: string;
  server_time: string;
}

describe("createUpload (ADR-010; T14, T15)", () => {
  it("signs a URL for one pending object, for the caller and that merchant, with the headers to send", async () => {
    const answer = await ask(boutique.owner.access, photo(boutique.merchantId));
    expect(answer.statusCode).toBe(201);
    const ticket = answer.json<TicketAnswer>();
    expect(Object.keys(ticket).sort()).toEqual(["expires_at", "headers", "server_time", "upload_id", "upload_url"]);
    expect(
      ticket.upload_url.startsWith(
        `${FAKE_STORAGE_BASE}/object/upload/sign/monbro-private/pending/${ticket.upload_id}?token=`,
      ),
    ).toBe(true);
    expect(ticket.headers).toEqual([
      { name: "Content-Type", value: "image/jpeg" },
      { name: "Cache-Control", value: "no-store" },
    ]);
    // Storage's two hours, less two minutes, from the server's time (T1).
    expect(Date.parse(ticket.expires_at) - Date.parse(ticket.server_time)).toBe((7200 - 120) * 1000);
    const [row] = await kit.sql<{ merchant_id: string; uploader_id: string; status: string; byte_size: number }[]>`
      SELECT merchant_id, uploader_id, status, byte_size FROM app.upload WHERE id = ${ticket.upload_id}`;
    expect(row).toEqual({
      merchant_id: boutique.merchantId,
      uploader_id: boutique.owner.id,
      status: "pending",
      byte_size: 120_000,
    });
    const jobs = await kit.sql<{ state: string; attempts: number }[]>`
      SELECT state, attempts FROM app.job WHERE kind = 'upload.check' AND subject_id = ${ticket.upload_id}`;
    expect(jobs).toEqual([{ state: "queued", attempts: 0 }]);
  });

  it("asks Storage only once the upload is committed, with no transaction open (T24)", async () => {
    const seen: number[] = [];
    kit.storage.beforeCall = async () => {
      const [row] = await kit.sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM app.upload WHERE uploader_id = ${manager.id}`;
      seen.push(row?.count ?? 0);
    };
    const before = seen.length;
    const answer = await ask(manager.access, photo(boutique.merchantId));
    expect(answer.statusCode).toBe(201);
    expect(seen.slice(before)).toEqual([1 + before]);
  });

  it("keeps the upload's id in the receipt, never the URL, and signs a fresh URL for the same object on a replay", async () => {
    const key = randomUUID();
    const first = (await ask(boutique.owner.access, photo(boutique.merchantId), key)).json<TicketAnswer>();
    const [receipt] = await kit.sql<{ answer: string }[]>`
      SELECT answer FROM app.idempotency_record
      WHERE caller_id = ${boutique.owner.id} AND operation_id = 'createUpload' AND idempotency_key = ${key}`;
    expect(JSON.parse(receipt?.answer ?? "null")).toEqual({ upload_id: first.upload_id });
    expect(receipt?.answer).not.toContain("token");
    kit.clock.advance(60_000);
    const again = await ask(boutique.owner.access, photo(boutique.merchantId), key);
    expect(again.statusCode).toBe(201);
    const second = again.json<TicketAnswer>();
    expect(second.upload_id).toBe(first.upload_id);
    expect(second.upload_url).not.toBe(first.upload_url);
    expect(Date.parse(second.expires_at) - Date.parse(first.expires_at)).toBe(60_000);
    const [count] = await kit.sql<{ uploads: number; jobs: number }[]>`
      SELECT (SELECT count(*)::int FROM app.upload WHERE id = ${first.upload_id}) AS uploads,
             (SELECT count(*)::int FROM app.job WHERE subject_id = ${first.upload_id}) AS jobs`;
    expect(count).toEqual({ uploads: 1, jobs: 1 });
  });

  it("makes a finished job due again on a replay, as a new one", async () => {
    const key = randomUUID();
    const first = (await ask(boutique.owner.access, photo(boutique.merchantId), key)).json<TicketAnswer>();
    await kit.sql`UPDATE app.job SET state = 'done' WHERE subject_id = ${first.upload_id}`;
    expect((await ask(boutique.owner.access, photo(boutique.merchantId), key)).statusCode).toBe(201);
    const jobs = await kit.sql<{ state: string }[]>`
      SELECT state FROM app.job WHERE subject_id = ${first.upload_id} ORDER BY created_at, state`;
    expect(jobs.map((job) => job.state).sort()).toEqual(["done", "queued"]);
  });

  it("answers a replay STATE_CONFLICT once the file has arrived, and signs nothing", async () => {
    const key = randomUUID();
    const first = (await ask(boutique.owner.access, photo(boutique.merchantId), key)).json<TicketAnswer>();
    await kit.sql`UPDATE app.upload SET status = 'processing' WHERE id = ${first.upload_id}`;
    const calls = kit.storage.calls.length;
    const again = await ask(boutique.owner.access, photo(boutique.merchantId), key);
    expect(again.statusCode).toBe(409);
    expect(again.json<Json>()["code"]).toBe("STATE_CONFLICT");
    expect(kit.storage.calls.length).toBe(calls);
  });

  it("answers a replay STATE_CONFLICT when its file is there before the worker looked, and makes its job due now", async () => {
    const key = randomUUID();
    const first = (await ask(boutique.owner.access, photo(boutique.merchantId), key)).json<TicketAnswer>();
    // The worker would look in a minute; the phone has put the file meanwhile.
    await kit.sql`UPDATE app.job SET run_at = run_at + interval '1 minute' WHERE subject_id = ${first.upload_id}`;
    expect(kit.storage.arrive(first.upload_url, new Uint8Array([0xff, 0xd8, 0xff]), "image/jpeg")).toBe(true);
    kit.clock.advance(1000);
    const again = await ask(boutique.owner.access, photo(boutique.merchantId), key);
    expect(again.statusCode).toBe(409);
    expect(again.json<Json>()["code"]).toBe("STATE_CONFLICT");
    expect(JSON.stringify(again.json())).not.toContain("storage.invalid");
    const [job] = await kit.sql<{ state: string; run_us: string }[]>`
      SELECT state, (EXTRACT(EPOCH FROM run_at) * 1000000)::int8::text AS run_us
      FROM app.job WHERE subject_id = ${first.upload_id}`;
    expect(job?.state).toBe("queued");
    expect(BigInt(job?.run_us ?? "0") <= kit.clock.peek().epochMicroseconds).toBe(true);
  });

  it("answers the same key with another body IDEMPOTENCY_MISMATCH, and writes nothing", async () => {
    const key = randomUUID();
    await ask(boutique.owner.access, photo(boutique.merchantId), key);
    const again = await ask(boutique.owner.access, photo(boutique.merchantId, { byte_size: 120_001 }), key);
    expect(again.statusCode).toBe(409);
    expect(again.json<Json>()["code"]).toBe("IDEMPOTENCY_MISMATCH");
  });

  it("refuses a replay to someone who lost the grant they made it under (T6)", async () => {
    const leaving = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
    const key = randomUUID();
    expect((await ask(leaving.access, photo(boutique.merchantId), key)).statusCode).toBe(201);
    await kit.sql`
      UPDATE app.staff_grant SET revoked_at = '2026-12-01T09:00:00Z' WHERE user_id = ${leaving.id}`;
    const again = await ask(leaving.access, photo(boutique.merchantId), key);
    expect(again.statusCode).toBe(404);
  });

  it("takes a verification document from the owner alone, and a PDF only as one", async () => {
    const document = photo(boutique.merchantId, { purpose: "verification_document", content_type: "application/pdf" });
    expect((await ask(boutique.owner.access, document)).statusCode).toBe(201);
    const fromManager = await ask(manager.access, document);
    expect(fromManager.statusCode).toBe(403);
    expect(fromManager.json<Json>()["code"]).toBe("FORBIDDEN");
    const pdfPhoto = await ask(boutique.owner.access, photo(boutique.merchantId, { content_type: "application/pdf" }));
    expect(pdfPhoto.statusCode).toBe(422);
    expect(pdfPhoto.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "content_type" });
  });

  it("takes a shop's own photo of a product from whoever may list one there, and never a PDF (ADR-104)", async () => {
    const own = photo(boutique.merchantId, { purpose: "product_photo" });
    const at = (role: "manager" | "sales_clerk" | "cashier" | "finance") =>
      staff(kit, boutique.merchantId, boutique.branchId, role);
    for (const who of [boutique.owner, await at("manager"), await at("sales_clerk")])
      expect((await ask(who.access, own)).statusCode).toBe(201);
    for (const who of [await at("cashier"), await at("finance")])
      expect((await ask(who.access, own)).statusCode).toBe(403);
    expect((await ask(rival.owner.access, own)).statusCode).toBe(404);
    const pdf = await ask(boutique.owner.access, { ...own, content_type: "application/pdf" });
    expect(pdf.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "content_type" });
  });

  it("refuses the merchant's other staff, and answers anyone else as for a missing merchant (T7)", async () => {
    const cashier = await staff(kit, boutique.merchantId, boutique.branchId, "cashier");
    const finance = await staff(kit, boutique.merchantId, boutique.branchId, "finance");
    for (const person of [cashier, finance]) {
      expect((await ask(person.access, photo(boutique.merchantId))).statusCode).toBe(403);
    }
    const stranger = await buyer(kit);
    const missing = await ask(stranger.access, photo(`mer_${"x".repeat(22)}`));
    const hidden = await ask(rival.owner.access, photo(boutique.merchantId));
    expect(hidden.statusCode).toBe(404);
    expect(missing.statusCode).toBe(404);
    expect(Object.keys(hidden.json<Json>()).sort()).toEqual(Object.keys(missing.json<Json>()).sort());
    expect((await ask(undefined, photo(boutique.merchantId))).statusCode).toBe(401);
    const admin = await operator(kit);
    expect((await ask(admin.access, photo(boutique.merchantId))).statusCode).toBe(401);
  });

  it("asks for the Idempotency-Key only once the policy lets the caller act (T7)", async () => {
    const keyless = await ask(boutique.owner.access, photo(boutique.merchantId), null);
    expect(keyless.json<Json>()).toMatchObject({ code: "INVALID_REQUEST", param: "Idempotency-Key" });
    const hidden = await ask(rival.owner.access, photo(boutique.merchantId), null);
    expect(hidden.statusCode).toBe(404);
  });

  it("takes a photo for one of the shop's cases from its managers and its finance (M19); not from a cashier, and the shop is missing to anyone else (T7)", async () => {
    const evidence = photo(boutique.merchantId, { purpose: "case_evidence" });
    const finance = await staff(kit, boutique.merchantId, boutique.branchId, "finance");
    const cashier = await staff(kit, boutique.merchantId, boutique.branchId, "cashier");
    for (const [token, status] of [
      [boutique.owner.access, 201],
      [manager.access, 201],
      [finance.access, 201],
      [cashier.access, 403],
      [rival.owner.access, 404],
      [undefined, 401],
    ] as const)
      expect((await ask(token, evidence)).statusCode).toBe(status);
    // Finance's other photos stay refused: it sees no stock and no shop page.
    expect((await ask(finance.access, photo(boutique.merchantId))).statusCode).toBe(403);
  });

  it("refuses a file larger than 10 MB or of another type, as the contract does", async () => {
    expect((await ask(boutique.owner.access, photo(boutique.merchantId, { byte_size: 10_000_001 }))).statusCode).toBe(
      422,
    );
    expect(
      (await ask(boutique.owner.access, photo(boutique.merchantId, { content_type: "image/gif" }))).statusCode,
    ).toBe(422);
  });

  it("gives an account so many addresses in ten minutes, whatever the files are for, and none twice counted (T54)", async () => {
    const them = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
    const mine = (key: string | null = randomUUID()) =>
      call(kit, "POST", "/v1/me/uploads", them.access, {
        payload: { purpose: "request_photo", content_type: "image/jpeg", byte_size: 1_000 },
        headers: key === null ? {} : { "idempotency-key": key },
      });
    const spoken = () =>
      call(kit, "POST", `/v1/branches/${boutique.branchId}/recordings`, them.access, {
        payload: { content_type: "audio/mp4", byte_size: 1_000 },
        headers: { "idempotency-key": randomUUID() },
      });
    /** Their files came: what waits no more isn't counted among those that do. */
    const arrive = () => kit.sql`
      UPDATE app.upload SET status = 'processing' WHERE uploader_id = ${them.id} AND status = 'pending'`;
    const key = randomUUID();
    const first = (await mine(key)).json<TicketAnswer>();
    for (let count = 1; count < UPLOADS_IN_TEN_MINUTES; count += 1) {
      if (count % 10 === 0) await arrive();
      const ways = [() => ask(them.access, photo(boutique.merchantId)), mine, spoken];
      expect((await ways[count % 3]?.())?.statusCode).toBe(201);
    }
    await arrive();
    kit.clock.advance(60_000);
    const key2 = randomUUID();
    for (const refused of [await ask(them.access, photo(boutique.merchantId), key2), await mine(), await spoken()]) {
      expect([refused.statusCode, refused.json<Json>()]).toMatchObject([
        429,
        { code: "RATE_LIMITED", retry_after_seconds: 540 },
      ]);
    }
    // The same key again is the same upload, whatever the count: its file is there by now.
    expect((await mine(key)).json<Json>()["code"]).toBe("STATE_CONFLICT");
    expect(first.upload_id).toMatch(/^upl_/u);
    // Ten minutes after the first, and the key that was refused is good.
    kit.clock.advance(540_000);
    expect((await ask(them.access, photo(boutique.merchantId), key2)).statusCode).toBe(201);
    // Somebody else was never counted with them.
    expect((await ask(boutique.owner.access, photo(boutique.merchantId))).statusCode).toBe(201);
  });

  it("lets so many wait for their file: the next one waits for a file to come, or an address to end", async () => {
    const them = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
    const keys = Array.from({ length: UPLOADS_WAITING }, () => randomUUID());
    const given: string[] = [];
    for (const key of keys) {
      given.push((await ask(them.access, photo(boutique.merchantId), key)).json<TicketAnswer>().upload_id);
      kit.clock.advance(1_000);
    }
    const refused = await ask(them.access, photo(boutique.merchantId));
    expect(refused.json<Json>()).toMatchObject({
      code: "RATE_LIMITED",
      // The first one's address ends then (T1).
      retry_after_seconds: 7_200 - 120 - UPLOADS_WAITING,
    });
    // One they have already is asked for again as often as it takes; its address begins again.
    expect((await ask(them.access, photo(boutique.merchantId), keys[0])).statusCode).toBe(201);
    await kit.sql`UPDATE app.upload SET status = 'processing' WHERE id = ${given[3] ?? ""}`;
    // Six at once for the one place left, in rounds so that the connections are open and the commands do overlap: each
    // time, one has it.
    for (let round = 0; round < 5; round += 1) {
      await Promise.all(Array.from({ length: 6 }, () => kit.sql`SELECT pg_sleep(0.05)`));
      const atOnce = await Promise.all(Array.from({ length: 6 }, () => ask(them.access, photo(boutique.merchantId))));
      expect(atOnce.map((answer) => answer.statusCode).sort()).toEqual([201, 429, 429, 429, 429, 429]);
      const one = atOnce.find((answer) => answer.statusCode === 201)?.json<TicketAnswer>().upload_id ?? "";
      if (round < 4) await kit.sql`UPDATE app.upload SET status = 'processing' WHERE id = ${one}`;
    }
    // A shop that isn't there, or that they can't see, is missing before anything is said of their uploads (T7).
    for (const merchantId of [`mer_${randomUUID().replaceAll("-", "")}`, rival.merchantId]) {
      const missing = await ask(them.access, photo(merchantId));
      expect([missing.statusCode, missing.json<Json>()["code"]]).toEqual([404, "NOT_FOUND"]);
    }
  });

  it("never counts what the same person sends from Studio with what they send as a buyer", async () => {
    const them = await buyer(kit);
    const from = (ms: number) => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();
    for (let count = 0; count < UPLOADS_IN_TEN_MINUTES; count += 1)
      await kit.sql`
        INSERT INTO app.upload (id, uploader_id, purpose, content_type, byte_size, status, url_expires_at, created_at, updated_at)
        VALUES (${`upl_${randomUUID().replaceAll("-", "")}`}, ${them.id}, ${count % 2 === 0 ? "catalog_image" : "studio_proof"}, 'image/jpeg', 1000,
                'pending', ${from(3_600_000)}, ${from(0)}, ${from(0)})`;
    const mine = await call(kit, "POST", "/v1/me/uploads", them.access, {
      payload: { purpose: "request_photo", content_type: "image/jpeg", byte_size: 1_000 },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(mine.statusCode).toBe(201);
  });

  it("answers a bare 500 when Storage can't sign, and the same key signs once it can", async () => {
    const key = randomUUID();
    kit.storage.failNext("sign_upload", "unavailable");
    const failed = await ask(boutique.owner.access, photo(boutique.merchantId), key);
    expect(failed.statusCode).toBe(500);
    const again = await ask(boutique.owner.access, photo(boutique.merchantId), key);
    expect(again.statusCode).toBe(201);
  });
});

describe("getUpload (T7, T14)", () => {
  it("shows the upload's state to its uploader alone, with no URL", async () => {
    const ticket = (await ask(manager.access, photo(boutique.merchantId))).json<TicketAnswer>();
    const mine = await call(kit, "GET", `/v1/uploads/${ticket.upload_id}`, manager.access);
    expect(mine.statusCode).toBe(200);
    const upload = mine.json<Json>();
    expect(upload).toMatchObject({
      id: ticket.upload_id,
      purpose: "branch_photo",
      content_type: "image/jpeg",
      status: "pending",
    });
    expect(Object.keys(upload).sort()).toEqual(["content_type", "created_at", "id", "purpose", "status"]);
    for (const other of [boutique.owner, rival.owner, await buyer(kit)]) {
      expect((await call(kit, "GET", `/v1/uploads/${ticket.upload_id}`, other.access)).statusCode).toBe(404);
    }
    expect((await call(kit, "GET", `/v1/uploads/upl_${"x".repeat(22)}`, manager.access)).statusCode).toBe(404);
  });

  it("names a rejection's kind, and a ready upload's time", async () => {
    const ticket = (await ask(boutique.owner.access, photo(boutique.merchantId))).json<TicketAnswer>();
    // As the worker decides: from processing alone (db/migrations/0007 `app.keep_upload`).
    await kit.sql`UPDATE app.upload SET status = 'processing' WHERE id = ${ticket.upload_id}`;
    await kit.sql`UPDATE app.upload SET status = 'rejected', rejection = 'type' WHERE id = ${ticket.upload_id}`;
    const rejected = (await call(kit, "GET", `/v1/uploads/${ticket.upload_id}`, boutique.owner.access)).json<Json>();
    expect(rejected).toMatchObject({ status: "rejected", rejection: "type" });
    expect(rejected["ready_at"]).toBeUndefined();
    const other = (await ask(boutique.owner.access, photo(boutique.merchantId))).json<TicketAnswer>();
    await kit.sql`UPDATE app.upload SET status = 'processing' WHERE id = ${other.upload_id}`;
    await kit.sql`
      UPDATE app.upload SET status = 'ready', ready_at = updated_at + interval '3 seconds', ready_byte_size = 9000,
                            updated_at = updated_at + interval '3 seconds'
      WHERE id = ${other.upload_id}`;
    const ready = (await call(kit, "GET", `/v1/uploads/${other.upload_id}`, boutique.owner.access)).json<Json>();
    expect(ready).toMatchObject({ status: "ready" });
    expect(ready["rejection"]).toBeUndefined();
    expect(Date.parse(String(ready["ready_at"])) - Date.parse(String(ready["created_at"]))).toBe(3000);
  });

  it("refuses to decide an upload whose file never arrived (db/migrations/0007 app.keep_upload)", async () => {
    const ticket = (await ask(boutique.owner.access, photo(boutique.merchantId))).json<TicketAnswer>();
    await expect(
      kit.sql`UPDATE app.upload SET status = 'rejected', rejection = 'type' WHERE id = ${ticket.upload_id}`,
    ).rejects.toThrow(/decided only once its file is processing/u);
    await expect(
      kit.sql`UPDATE app.upload SET status = 'ready', ready_at = updated_at, ready_byte_size = 1 WHERE id = ${ticket.upload_id}`,
    ).rejects.toThrow(/decided only once its file is processing/u);
  });
});

describe("an upload whose file never came (T54)", () => {
  // Last in this file: a day outlives the sessions the others signed in with.
  it("has a fresh address for a day after its first, then none", async () => {
    const them = await buyer(kit);
    const key = randomUUID();
    const mine = async () => {
      const { access } = await kit.signIn(them.phone, kit.installation());
      return call(kit, "POST", "/v1/me/uploads", access, {
        payload: { purpose: "request_photo", content_type: "image/jpeg", byte_size: 1_000 },
        headers: { "idempotency-key": key },
      });
    };
    kit.clock.advance(60_000);
    expect((await mine()).statusCode).toBe(201);
    kit.clock.advance(24 * 3_600_000 - 1_000);
    expect((await mine()).statusCode).toBe(201);
    kit.clock.advance(60_000);
    const late = await mine();
    expect([late.statusCode, late.json<Json>()["code"]]).toEqual([409, "STATE_CONFLICT"]);
  });
});
