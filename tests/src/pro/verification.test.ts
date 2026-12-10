// Submitting a merchant for verification (the contract's submitVerification; spec §18; M02; F23 to
// F25; FQ39; T6, T7, T54; docs/plans/stage-1-verification.md section 2): from draft or needs
// information only, everything missing named in order, documents only as Studio asked, each
// document's refusals, and the receipt.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { label, Places, uid } from "../geography/places.ts";
import { addBranch, comparable, plantUpload, shop, staff, submit, verify, withPhoto, type Shop } from "./shops.ts";

const kit = makeKit();
const places = new Places(kit);
let zoneId: string;
let cityId: string;
let rizId: string;
let rival: Shop;

beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  cityId = city.id;
  zoneId = (await places.zone(city.id, true, `Gounghin ${tag}`)).id;
  rizId = (await places.category(true, undefined, `Riz ${tag}`)).id;
  rival = await shop(kit, zoneId, [rizId], { business_name: "Wend Électronique" });
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

/** A shop whose first branch has its photo: ready to submit. */
async function readyShop(): Promise<Shop> {
  const boutique = await shop(kit, zoneId, [rizId]);
  await withPhoto(kit, boutique);
  return boutique;
}

const verificationOf = async (at: Shop) =>
  (await kit.get(`/v1/merchants/${at.merchantId}`, at.owner.access)).json<{ verification: Json }>().verification;

/** Puts the verification in needs_information directly, as Studio's decision would. */
async function askFor(at: Shop, items: readonly string[]): Promise<void> {
  await kit.sql`
    UPDATE app.verification
    SET status = 'needs_information', requested_items = ${kit.sql.json([...items])}, reason = 'Photo illisible'
    WHERE merchant_id = ${at.merchantId}`;
}

describe("submitVerification (spec §18; M02)", () => {
  it("submits a complete draft with no document (FQ39), and writes its history", async () => {
    const boutique = await readyShop();
    const answer = await submit(kit, boutique.owner.access, boutique.merchantId, {
      documents: [],
      note: "Ouvert depuis 2019.",
    });
    expect(answer.statusCode).toBe(201);
    const verification = answer.json<Json>();
    expect(verification).toMatchObject({
      status: "submitted",
      permitted_activities: [],
      requested_items: [],
      version: 2,
      submitted_at: new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString(),
    });
    expect(verification["reason"]).toBeUndefined();
    expect(await verificationOf(boutique)).toEqual(verification);
    const events = await kit.sql<{ status: string; by_party: string; actor_id: string; note: string | null }[]>`
      SELECT e.status, e.by_party, e.actor_id, e.note FROM app.verification_event e
      JOIN app.verification v ON v.id = e.verification_id WHERE v.merchant_id = ${boutique.merchantId}`;
    expect(events).toEqual([
      { status: "submitted", by_party: "merchant", actor_id: boutique.owner.id, note: "Ouvert depuis 2019." },
    ]);
  });

  it("names each thing missing, in the contract's order, and writes nothing (F23)", async () => {
    const boutique = await shop(kit, zoneId, [rizId]);
    expect((await submit(kit, boutique.owner.access, boutique.merchantId)).json<Json>()).toMatchObject({
      code: "VERIFICATION_INCOMPLETE",
      missing: ["branch_photo"],
    });
    await withPhoto(kit, boutique);
    // A second branch with no hours and no photo, in a zone that then closes.
    const closing = (await places.zone(cityId, true, `Dassasgho ${label()}`)).id;
    await addBranch(kit, boutique, closing, `Annexe ${label()}`);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${closing}`;
    await kit.sql`UPDATE app.category SET active = false WHERE id IN (
      SELECT category_id FROM app.merchant_category WHERE merchant_id = ${boutique.merchantId})`;
    try {
      const answer = await submit(kit, boutique.owner.access, boutique.merchantId);
      expect(answer.statusCode).toBe(422);
      expect(answer.json<Json>()).toMatchObject({
        code: "VERIFICATION_INCOMPLETE",
        missing: ["categories", "branch_zone", "branch_hours", "branch_photo"],
      });
    } finally {
      await kit.sql`UPDATE app.category SET active = true WHERE id = ${rizId}`;
    }
    expect((await verificationOf(boutique))["status"]).toBe("draft");
  });

  it("asks a resubmission for each document Studio asked for, then takes it (FQ39)", async () => {
    const boutique = await readyShop();
    await askFor(boutique, ["identity_document", "branch_photo"]);
    const without = await submit(kit, boutique.owner.access, boutique.merchantId);
    expect(without.json<Json>()).toMatchObject({ code: "VERIFICATION_INCOMPLETE", missing: ["identity_document"] });
    const document = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "verification_document");
    const answer = await submit(kit, boutique.owner.access, boutique.merchantId, {
      documents: [{ upload_id: document, kind: "identity_document" }],
    });
    expect(answer.statusCode).toBe(201);
    expect(answer.json<Json>()).toMatchObject({ status: "submitted", requested_items: [] });
    expect(answer.json<Json>()["reason"]).toBeUndefined();
    const [stored] = await kit.sql<{ kind: string; branch_id: string | null }[]>`
      SELECT kind, branch_id FROM app.verification_document WHERE upload_id = ${document}`;
    expect(stored).toEqual({ kind: "identity_document", branch_id: null });
  });

  it("takes documents with a first submission too, a branch document naming its branch", async () => {
    const boutique = await readyShop();
    const identity = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "verification_document");
    const branch = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "verification_document", {
      contentType: "image/jpeg",
    });
    const answer = await submit(kit, boutique.owner.access, boutique.merchantId, {
      documents: [
        { upload_id: identity, kind: "identity_document" },
        { upload_id: branch, kind: "branch_document", branch_id: boutique.branchId },
      ],
    });
    expect(answer.statusCode).toBe(201);
    const rows = await kit.sql<{ upload_id: string; kind: string; branch_id: string | null }[]>`
      SELECT upload_id, kind, branch_id FROM app.verification_document WHERE merchant_id = ${boutique.merchantId}
      ORDER BY kind DESC`;
    expect(rows).toEqual([
      { upload_id: identity, kind: "identity_document", branch_id: null },
      { upload_id: branch, kind: "branch_document", branch_id: boutique.branchId },
    ]);
  });

  it("refuses documents that aren't shaped as the contract says, the caller's own, this merchant's, or ready", async () => {
    const boutique = await readyShop();
    const own = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "verification_document");
    const manager = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
    const cases: [string, Json[], number, string][] = [
      [
        "a repeated upload",
        [
          { upload_id: own, kind: "identity_document" },
          { upload_id: own, kind: "identity_document" },
        ],
        422,
        "INVALID_REQUEST",
      ],
      [
        "an identity document naming a branch",
        [{ upload_id: own, kind: "identity_document", branch_id: boutique.branchId }],
        422,
        "INVALID_REQUEST",
      ],
      ["a branch document without its branch", [{ upload_id: own, kind: "branch_document" }], 422, "INVALID_REQUEST"],
      [
        "a competitor's document",
        [
          {
            upload_id: await plantUpload(kit, rival.merchantId, rival.owner.id, "verification_document"),
            kind: "identity_document",
          },
        ],
        404,
        "NOT_FOUND",
      ],
      [
        "a photo",
        [
          {
            upload_id: await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo"),
            kind: "identity_document",
          },
        ],
        404,
        "NOT_FOUND",
      ],
      [
        "someone else's upload",
        [
          {
            upload_id: await plantUpload(kit, boutique.merchantId, manager.id, "verification_document"),
            kind: "identity_document",
          },
        ],
        404,
        "NOT_FOUND",
      ],
      [
        "a competitor's branch",
        [{ upload_id: own, kind: "branch_document", branch_id: rival.branchId }],
        404,
        "NOT_FOUND",
      ],
      [
        "a document still being checked",
        [
          {
            upload_id: await plantUpload(kit, boutique.merchantId, boutique.owner.id, "verification_document", {
              status: "processing",
            }),
            kind: "identity_document",
          },
        ],
        409,
        "MEDIA_NOT_READY",
      ],
      [
        "a refused document",
        [
          {
            upload_id: await plantUpload(kit, boutique.merchantId, boutique.owner.id, "verification_document", {
              status: "rejected",
            }),
            kind: "identity_document",
          },
        ],
        409,
        "MEDIA_NOT_READY",
      ],
    ];
    for (const [name, documents, status, code] of cases) {
      const answer = await submit(kit, boutique.owner.access, boutique.merchantId, { documents });
      expect([name, answer.statusCode, answer.json<Json>()["code"], answer.json<Json>()["param"]]).toEqual([
        name,
        status,
        code,
        "documents",
      ]);
    }
    expect((await verificationOf(boutique))["status"]).toBe("draft");
  });

  it("answers a competitor's document exactly as an id that names nothing, headers and body (T7)", async () => {
    const boutique = await readyShop();
    const theirs = await plantUpload(kit, rival.merchantId, rival.owner.id, "verification_document");
    const answers = [];
    for (const id of [theirs, uid("upl")]) {
      const answer = await submit(kit, boutique.owner.access, boutique.merchantId, {
        documents: [{ upload_id: id, kind: "identity_document" }],
      });
      answers.push(comparable(answer));
    }
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[0]?.["status"]).toBe(404);
  });

  it("refuses a document already submitted, on a resubmission", async () => {
    const boutique = await readyShop();
    const document = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "verification_document");
    await submit(kit, boutique.owner.access, boutique.merchantId, {
      documents: [{ upload_id: document, kind: "identity_document" }],
    });
    await askFor(boutique, ["identity_document"]);
    const answer = await submit(kit, boutique.owner.access, boutique.merchantId, {
      documents: [{ upload_id: document, kind: "identity_document" }],
    });
    expect([answer.statusCode, answer.json<Json>()["param"]]).toEqual([404, "documents"]);
  });

  it("answers STATE_CONFLICT once submitted or decided", async () => {
    const boutique = await readyShop();
    expect((await submit(kit, boutique.owner.access, boutique.merchantId)).statusCode).toBe(201);
    expect((await submit(kit, boutique.owner.access, boutique.merchantId)).json<Json>()["code"]).toBe("STATE_CONFLICT");
    for (const status of ["approved", "restricted", "rejected"]) {
      await verify(kit, boutique.merchantId, status, status === "rejected" ? [] : ["answer_requests"]);
      const answer = await submit(kit, boutique.owner.access, boutique.merchantId);
      expect([status, answer.statusCode, answer.json<Json>()["code"]]).toEqual([status, 409, "STATE_CONFLICT"]);
    }
  });

  it("answers the same key and body with the first answer, and writes once (T54)", async () => {
    const boutique = await readyShop();
    const key = randomUUID();
    const first = await submit(kit, boutique.owner.access, boutique.merchantId, { documents: [] }, key);
    kit.clock.advance(60_000);
    const again = await submit(kit, boutique.owner.access, boutique.merchantId, { documents: [] }, key);
    expect(again.statusCode).toBe(201);
    expect(again.body).toBe(first.body);
    const other = await submit(kit, boutique.owner.access, boutique.merchantId, { documents: [], note: "Autre" }, key);
    expect(other.json<Json>()["code"]).toBe("IDEMPOTENCY_MISMATCH");
    const [row] = await kit.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.verification_event e JOIN app.verification v ON v.id = e.verification_id
      WHERE v.merchant_id = ${boutique.merchantId}`;
    expect(row?.n).toBe(1);
  });

  it("is the owner's alone: a manager FORBIDDEN, a competitor NOT_FOUND, a missing key judged after the policy (T7)", async () => {
    const boutique = await readyShop();
    const manager = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
    expect((await submit(kit, manager.access, boutique.merchantId)).statusCode).toBe(403);
    expect((await submit(kit, rival.owner.access, boutique.merchantId)).statusCode).toBe(404);
    expect((await submit(kit, rival.owner.access, boutique.merchantId, { documents: [] }, null)).statusCode).toBe(404);
    const keyless = await submit(kit, boutique.owner.access, boutique.merchantId, { documents: [] }, null);
    expect([keyless.statusCode, keyless.json<Json>()["param"]]).toEqual([422, "Idempotency-Key"]);
    expect((await submit(kit, undefined, boutique.merchantId)).statusCode).toBe(401);
  });

  it("judges a submission after a photo's removal under way commits: it waits for the branch, then finds no photo", async () => {
    const boutique = await readyShop();
    const started: Promise<{ statusCode: number; json: () => unknown }>[] = [];
    await kit.sql.begin(async (tx) => {
      // The removal holds the branch's row, as updateBranch does, and takes the photo off.
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await tx`SELECT id FROM app.branch WHERE id = ${boutique.branchId} FOR UPDATE`;
      await tx`
        UPDATE app.branch_photo SET detached_at = '2026-12-02T08:42:00Z'
        WHERE branch_id = ${boutique.branchId} AND detached_at IS NULL`;
      started.push(submit(kit, boutique.owner.access, boutique.merchantId));
      for (let look = 0; ; look += 1) {
        const [row] = await kit.sql<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
          WHERE ${me?.pid ?? 0}::int = ANY(pg_catalog.pg_blocking_pids(pid))`;
        if ((row?.waiting ?? 0) > 0) break;
        if (look === 250) throw new Error("verification: the submission never waited on the branch");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    });
    const answer = await started[0];
    expect(answer?.json()).toMatchObject({ code: "VERIFICATION_INCOMPLETE", missing: ["branch_photo"] });
    expect((await verificationOf(boutique))["status"]).toBe("draft");
  });
});
