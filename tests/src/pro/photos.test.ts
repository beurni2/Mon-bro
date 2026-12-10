// A branch's photos (the contract's `photo_upload_ids` and Branch.photos; M20; F22, F25; ADR-010; T7,
// T14, T24, T54; docs/plans/stage-1-verification.md section 2): who may attach which upload, the
// order, the history kept, the change that changes nothing, and read URLs signed after the commit
// and never stored.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { call, label, Places, uid } from "../geography/places.ts";
import { addBranch, comparable, patchBranch, plantUpload, shop, staff, type Person, type Shop } from "./shops.ts";

const kit = makeKit();
const places = new Places(kit);
let boutique: Shop;
let rival: Shop;
let manager: Person;
let cashier: Person;
let zoneId: string;

beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  const zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  zoneId = zone.id;
  const riz = await places.category(true, undefined, `Riz ${tag}`);
  boutique = await shop(kit, zone.id, [riz.id]);
  rival = await shop(kit, zone.id, [riz.id], { business_name: "Wend Électronique" });
  manager = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
  cashier = await staff(kit, boutique.merchantId, boutique.branchId, "cashier");
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});
beforeEach(() => {
  kit.storage.beforeCall = undefined;
});

interface Photo {
  id: string;
  url: string;
  width: number;
  height: number;
}

const photosOf = (answer: { json: () => unknown }) => (answer.json() as { photos: Photo[] }).photos;
const versionOf = async (branchId: string, token: string) =>
  (await kit.get(`/v1/branches/${branchId}`, token)).json<Json>()["version"] as number;

/** A branch of the boutique's own, so each test starts with no photo. */
const freshBranch = () => addBranch(kit, boutique, zoneId, `Annexe ${label()}`);

describe("attaching photos (photo_upload_ids)", () => {
  it("attaches the caller's ready photos in order, each with a read URL of its checked copy, an hour long", async () => {
    const branchId = await freshBranch();
    const first = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo");
    const second = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo", {
      contentType: "image/png",
      width: 640,
      height: 480,
    });
    const before = await versionOf(branchId, boutique.owner.access);
    const answer = await patchBranch(kit, boutique.owner.access, branchId, { photo_upload_ids: [second, first] });
    expect(answer.statusCode).toBe(200);
    const photos = photosOf(answer);
    expect(photos.map((photo) => [photo.id, photo.width, photo.height])).toEqual([
      [second, 640, 480],
      [first, 1200, 900],
    ]);
    for (const photo of photos) {
      expect(Object.keys(photo).sort()).toEqual(["height", "id", "url", "width"]);
      expect(kit.storage.readSigned(photo.url)).toEqual({
        name: `monbro-private/checked/${photo.id}`,
        seconds: 3600,
      });
    }
    expect(answer.json<Json>()["version"]).toBe(before + 1);
    // getBranch shows the same photos, with URLs signed anew.
    const read = await kit.get(`/v1/branches/${branchId}`, boutique.owner.access);
    expect(photosOf(read).map((photo) => photo.id)).toEqual([second, first]);
    expect(photosOf(read)[0]?.url).not.toBe(photos[0]?.url);
  });

  it("writes nothing for a change that changes nothing, such as a retry once the first try went through", async () => {
    const branchId = await freshBranch();
    const photo = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo");
    const first = await patchBranch(kit, boutique.owner.access, branchId, { photo_upload_ids: [photo] });
    const version = first.json<Json>()["version"] as number;
    const [before] = await kit.sql<{ updated_at: Date }[]>`SELECT updated_at FROM app.branch WHERE id = ${branchId}`;
    kit.clock.advance(60_000);
    const again = await patchBranch(kit, boutique.owner.access, branchId, {
      photo_upload_ids: [photo],
      name: first.json<Json>()["name"],
    });
    expect(again.statusCode).toBe(200);
    expect(again.json<Json>()["version"]).toBe(version);
    expect(photosOf(again).map((item) => item.id)).toEqual([photo]);
    const [after] = await kit.sql<{ updated_at: Date }[]>`SELECT updated_at FROM app.branch WHERE id = ${branchId}`;
    expect(after?.updated_at).toEqual(before?.updated_at);
  });

  it("keeps a photo by its id, reorders, and keeps the one taken off detached, never attached again", async () => {
    const branchId = await freshBranch();
    const a = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo");
    const b = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo");
    await patchBranch(kit, boutique.owner.access, branchId, { photo_upload_ids: [a, b] });
    const reordered = await patchBranch(kit, boutique.owner.access, branchId, { photo_upload_ids: [b, a] });
    expect(photosOf(reordered).map((photo) => photo.id)).toEqual([b, a]);
    const replaced = await patchBranch(kit, boutique.owner.access, branchId, { photo_upload_ids: [b] });
    expect(photosOf(replaced).map((photo) => photo.id)).toEqual([b]);
    const rows = await kit.sql<{ upload_id: string; detached: boolean }[]>`
      SELECT upload_id, detached_at IS NOT NULL AS detached FROM app.branch_photo
      WHERE branch_id = ${branchId} ORDER BY upload_id`;
    expect(Object.fromEntries(rows.map((row) => [row.upload_id, row.detached]))).toEqual({ [a]: true, [b]: false });
    const back = await patchBranch(kit, boutique.owner.access, branchId, { photo_upload_ids: [b, a] });
    expect(back.statusCode).toBe(404);
    expect(back.json<Json>()["param"]).toBe("photo_upload_ids");
    // Taking every photo off leaves none, the missing-photo state (FQ19).
    const none = await patchBranch(kit, boutique.owner.access, branchId, { photo_upload_ids: [] });
    expect(photosOf(none)).toEqual([]);
  });

  it("lets a manager attach their own photo at their branch", async () => {
    const photo = await plantUpload(kit, boutique.merchantId, manager.id, "branch_photo");
    const answer = await patchBranch(kit, manager.access, boutique.branchId, { photo_upload_ids: [photo] });
    expect(answer.statusCode).toBe(200);
    expect(photosOf(answer).map((item) => item.id)).toEqual([photo]);
  });

  it("answers NOT_FOUND for any upload that isn't the caller's own unattached branch photo of this merchant (T7)", async () => {
    const branchId = await freshBranch();
    const other = await freshBranch();
    const attachedElsewhere = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo");
    await patchBranch(kit, boutique.owner.access, other, { photo_upload_ids: [attachedElsewhere] });
    const cases: Record<string, string> = {
      "a competitor's photo": await plantUpload(kit, rival.merchantId, rival.owner.id, "branch_photo"),
      "a manager's photo, for the owner": await plantUpload(kit, boutique.merchantId, manager.id, "branch_photo"),
      "a verification document": await plantUpload(
        kit,
        boutique.merchantId,
        boutique.owner.id,
        "verification_document",
      ),
      "a catalog photo": await plantUpload(kit, boutique.merchantId, boutique.owner.id, "catalog_photo"),
      "another branch's photo": attachedElsewhere,
      "no upload at all": `upl_${randomUUID().replaceAll("-", "")}`,
    };
    for (const [name, id] of Object.entries(cases)) {
      const answer = await patchBranch(kit, boutique.owner.access, branchId, { photo_upload_ids: [id] });
      expect([name, answer.statusCode, answer.json<Json>()["code"], answer.json<Json>()["param"]]).toEqual([
        name,
        404,
        "NOT_FOUND",
        "photo_upload_ids",
      ]);
    }
    const [row] = await kit.sql<
      { n: number }[]
    >`SELECT count(*)::int AS n FROM app.branch_photo WHERE branch_id = ${branchId}`;
    expect(row?.n).toBe(0);
  });

  it("answers a competitor's photo exactly as an id that names nothing, headers and body (T7)", async () => {
    const branchId = await freshBranch();
    const version = await versionOf(branchId, boutique.owner.access);
    const theirs = await plantUpload(kit, rival.merchantId, rival.owner.id, "branch_photo");
    const answers = [];
    for (const id of [theirs, uid("upl")]) {
      const answer = await patchBranch(kit, boutique.owner.access, branchId, { photo_upload_ids: [id] }, version);
      answers.push(comparable(answer));
    }
    expect(answers[0]).toEqual(answers[1]);
  });

  it("makes a second attach of one photo wait for the first, then answers it NOT_FOUND, never a fault", async () => {
    const first = await freshBranch();
    const second = await freshBranch();
    const photo = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo");
    const version = await versionOf(second, boutique.owner.access);
    const started: Promise<{ statusCode: number; json: () => unknown }>[] = [];
    await kit.sql.begin(async (tx) => {
      // The first attach holds the upload's lock, as updateBranch's does, and attaches it.
      const [me] = await tx<{ pid: number }[]>`SELECT pg_catalog.pg_backend_pid() AS pid`;
      await tx`SELECT id FROM app.upload WHERE id = ${photo} FOR UPDATE`;
      await tx`
        INSERT INTO app.branch_photo (upload_id, merchant_id, branch_id, position, attached_at)
        VALUES (${photo}, ${boutique.merchantId}, ${first}, 0, '2026-12-02T08:41:00Z')`;
      started.push(patchBranch(kit, boutique.owner.access, second, { photo_upload_ids: [photo] }, version));
      for (let look = 0; ; look += 1) {
        const [row] = await kit.sql<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_catalog.pg_stat_activity
          WHERE ${me?.pid ?? 0}::int = ANY(pg_catalog.pg_blocking_pids(pid))`;
        if ((row?.waiting ?? 0) > 0) break;
        if (look === 250) throw new Error("photos: the second attach never waited on the upload");
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    });
    const answer = await started[0];
    expect([answer?.statusCode, (answer?.json() as Json)["param"]]).toEqual([404, "photo_upload_ids"]);
    const rows = await kit.sql<
      { branch_id: string }[]
    >`SELECT branch_id FROM app.branch_photo WHERE upload_id = ${photo}`;
    expect(rows).toEqual([{ branch_id: first }]);
  });

  it("answers MEDIA_NOT_READY for the caller's photo still being checked, or refused", async () => {
    const branchId = await freshBranch();
    for (const status of ["pending", "processing", "rejected"] as const) {
      const id = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo", { status });
      const answer = await patchBranch(kit, boutique.owner.access, branchId, { photo_upload_ids: [id] });
      expect([status, answer.statusCode, answer.json<Json>()["code"], answer.json<Json>()["param"]]).toEqual([
        status,
        409,
        "MEDIA_NOT_READY",
        "photo_upload_ids",
      ]);
    }
  });

  it("refuses a cashier, who can see the branch, and a competitor, who can't (T7, T20)", async () => {
    const photo = await plantUpload(kit, boutique.merchantId, cashier.id, "branch_photo");
    const refused = await patchBranch(kit, cashier.access, boutique.branchId, { photo_upload_ids: [photo] }, 1);
    expect(refused.statusCode).toBe(403);
    const hidden = await call(kit, "PATCH", `/v1/branches/${boutique.branchId}`, rival.owner.access, {
      payload: { photo_upload_ids: [photo] },
      headers: { "if-match": '"1"' },
    });
    expect(hidden.statusCode).toBe(404);
  });

  it("signs the URLs only after the commit, with no transaction open (T24)", async () => {
    const branchId = await freshBranch();
    const photo = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo");
    const seen: number[] = [];
    kit.storage.beforeCall = async () => {
      const [row] = await kit.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM app.branch_photo WHERE upload_id = ${photo} AND detached_at IS NULL`;
      seen.push(row?.n ?? 0);
    };
    const answer = await patchBranch(kit, boutique.owner.access, branchId, { photo_upload_ids: [photo] });
    expect(answer.statusCode).toBe(200);
    expect(seen).toEqual([1]);
  });

  it("fails rather than show a photo as missing when Storage can't sign", async () => {
    const branchId = await freshBranch();
    const photo = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo");
    await patchBranch(kit, boutique.owner.access, branchId, { photo_upload_ids: [photo] });
    kit.storage.failNext("sign_read", "unavailable");
    const answer = await kit.get(`/v1/branches/${branchId}`, boutique.owner.access);
    expect(answer.statusCode).toBe(500);
  });
});

describe("createBranch with photos", () => {
  it("attaches them, and a replay answers from a receipt that holds no URL, with URLs signed anew (T54)", async () => {
    const photo = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo");
    const key = randomUUID();
    const body = { name: `Annexe ${label()}`, address: "Rue 9", hours: [], zone_id: zoneId, photo_upload_ids: [photo] };
    const first = await call(kit, "POST", `/v1/merchants/${boutique.merchantId}/branches`, boutique.owner.access, {
      payload: body,
      headers: { "idempotency-key": key },
    });
    expect(first.statusCode).toBe(201);
    expect(photosOf(first).map((item) => item.id)).toEqual([photo]);
    const [receipt] = await kit.sql<{ answer: string }[]>`
      SELECT answer FROM app.idempotency_record
      WHERE caller_id = ${boutique.owner.id} AND operation_id = 'createBranch' AND idempotency_key = ${key}`;
    expect(receipt?.answer).not.toContain("storage.invalid");
    expect(receipt?.answer).not.toContain("token");
    expect((JSON.parse(receipt?.answer ?? "{}") as { photos: Json[] }).photos).toEqual([
      { id: photo, width: 1200, height: 900 },
    ]);
    const again = await call(kit, "POST", `/v1/merchants/${boutique.merchantId}/branches`, boutique.owner.access, {
      payload: body,
      headers: { "idempotency-key": key },
    });
    expect(again.statusCode).toBe(201);
    expect(again.json<Json>()["id"]).toBe(first.json<Json>()["id"]);
    expect(photosOf(again)[0]?.url).not.toBe(photosOf(first)[0]?.url);
    expect(kit.storage.readSigned(photosOf(again)[0]?.url ?? "")?.name).toBe(`monbro-private/checked/${photo}`);
  });

  it("keeps the branch when Storage can't sign after the commit, and the retry with the key answers it", async () => {
    const photo = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo");
    const key = randomUUID();
    const name = `Annexe ${label()}`;
    const body = { name, address: "Rue 9", hours: [], zone_id: zoneId, photo_upload_ids: [photo] };
    const post = () =>
      call(kit, "POST", `/v1/merchants/${boutique.merchantId}/branches`, boutique.owner.access, {
        payload: body,
        headers: { "idempotency-key": key },
      });
    kit.storage.failNext("sign_read", "unavailable");
    expect((await post()).statusCode).toBe(500);
    const [row] = await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.branch WHERE name = ${name}`;
    expect(row?.n).toBe(1);
    const again = await post();
    expect(again.statusCode).toBe(201);
    expect(photosOf(again).map((item) => item.id)).toEqual([photo]);
    expect(kit.storage.readSigned(photosOf(again)[0]?.url ?? "")?.name).toBe(`monbro-private/checked/${photo}`);
  });

  it("writes no branch when a photo is refused", async () => {
    const name = `Annexe ${label()}`;
    const answer = await call(kit, "POST", `/v1/merchants/${boutique.merchantId}/branches`, boutique.owner.access, {
      payload: {
        name,
        address: "Rue 9",
        hours: [],
        zone_id: zoneId,
        photo_upload_ids: [await plantUpload(kit, rival.merchantId, rival.owner.id, "branch_photo")],
      },
      headers: { "idempotency-key": randomUUID() },
    });
    expect(answer.statusCode).toBe(404);
    expect(answer.json<Json>()["param"]).toBe("photo_upload_ids");
    const [row] = await kit.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM app.branch WHERE name = ${name}`;
    expect(row?.n).toBe(0);
  });
});

describe("the storefront preview's photos (M20)", () => {
  it("shows each photo's read URL and size, without the id the shop's forms use", async () => {
    const branchId = await freshBranch();
    const photo = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo");
    await patchBranch(kit, boutique.owner.access, branchId, { photo_upload_ids: [photo] });
    const answer = await kit.get(`/v1/branches/${branchId}/storefront-preview`, boutique.owner.access);
    expect(answer.statusCode).toBe(200);
    const photos = answer.json<{ storefront: { photos: Json[] } }>().storefront.photos;
    expect(photos).toHaveLength(1);
    expect(Object.keys(photos[0] ?? {}).sort()).toEqual(["height", "url", "width"]);
    expect(kit.storage.readSigned(photos[0]?.["url"] as string)?.name).toBe(`monbro-private/checked/${photo}`);
  });
});
