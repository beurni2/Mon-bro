// An address's own check, the shop's side (the contract's submitBranchCheck, Branch.check_state and
// Merchant.branch_checks; spec §18, §26; FQ146; T1, T6, T7, T14, T24, T54; docs/plans/stage-4-branch-check.md):
// which addresses have one; what's missing named in order; documents only as Studio asked, each document's
// refusals; who may send; the receipt, and two sendings at once; the zone, which moves only until somebody judges it.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { label, Places, uid } from "../geography/places.ts";
import {
  addBranch,
  addLater,
  checkApproved,
  comparable,
  patchBranch,
  plantUpload,
  readyAddress,
  sendCheck,
  shop,
  staff,
  submit,
  verify,
  withPhoto,
  type Shop,
} from "./shops.ts";

const kit = makeKit();
const places = new Places(kit);
let zone: { id: string; name: string };
let pissy: { id: string; name: string };
let cityId: string;
let rizId: string;

beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  cityId = city.id;
  zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  pissy = await places.zone(city.id, true, `Pissy ${tag}`);
  rizId = (await places.category(true, undefined, `Riz ${tag}`)).id;
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

/** A shop whose file is approved. */
async function approvedShop(): Promise<Shop> {
  const boutique = await shop(kit, zone.id, [rizId]);
  await verify(kit, boutique.merchantId, "approved", ["answer_requests"]);
  return boutique;
}

/** An address added after that, with its hours and its photo: ready to send. */
async function readyLater(at: Shop): Promise<string> {
  const id = await addLater(kit, at, zone.id, `Annexe ${label()}`);
  await readyAddress(kit, at, id);
  return id;
}

const branch = async (at: Shop, id: string) => (await kit.get(`/v1/branches/${id}`, at.owner.access)).json<Json>();
const checks = async (at: Shop) =>
  (await kit.get(`/v1/merchants/${at.merchantId}`, at.owner.access)).json<{ branch_checks: Json[] }>().branch_checks;
const nowIso = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();

/** Studio's request for more, planted as its decision writes it (./studio-branch-checks.test.ts). */
const askFor = (branchId: string, items: readonly string[]) => kit.sql`
  UPDATE app.branch_check
  SET state = 'needs_information', requested_items = ${kit.sql.json([...items])}, reason = 'Photo illisible',
      decided_at = submitted_at, version = version + 1
  WHERE branch_id = ${branchId}`;

describe("which addresses have a check of their own (FQ146)", () => {
  it("none while the shop's file is a draft: an address added then is judged with it", async () => {
    const boutique = await shop(kit, zone.id, [rizId]);
    await withPhoto(kit, boutique);
    const second = await addLater(kit, boutique, zone.id, "Avant l'envoi");
    expect(await checks(boutique)).toEqual([]);
    // The file asks for it as for the first.
    expect((await submit(kit, boutique.owner.access, boutique.merchantId)).json<Json>()).toMatchObject({
      code: "VERIFICATION_INCOMPLETE",
      missing: ["branch_hours", "branch_photo"],
    });
    await readyAddress(kit, boutique, second);
    kit.clock.advance(1000);
    expect((await submit(kit, boutique.owner.access, boutique.merchantId)).statusCode).toBe(201);
    expect(await checks(boutique)).toEqual([]);
    expect((await branch(boutique, second))["check_state"]).toBeUndefined();
    expect((await sendCheck(kit, boutique.owner.access, second)).json<Json>()["code"]).toBe("STATE_CONFLICT");
  });

  it("each one added once the file was first sent, whatever Studio has answered; it never holds the file back", async () => {
    const boutique = await shop(kit, zone.id, [rizId]);
    await withPhoto(kit, boutique);
    expect((await submit(kit, boutique.owner.access, boutique.merchantId)).statusCode).toBe(201);
    const later = await addLater(kit, boutique, pissy.id, "Annexe Pissy");
    expect((await branch(boutique, later))["check_state"]).toBe("to_send");
    expect((await branch(boutique, boutique.branchId))["check_state"]).toBeUndefined();
    expect(await checks(boutique)).toEqual([
      {
        branch: {
          id: later,
          merchant_id: boutique.merchantId,
          name: "Annexe Pissy",
          zone: { id: pissy.id, name: pissy.name },
        },
        state: "to_send",
        requested_items: [],
      },
    ]);
    // Studio asks for something about the file: it's sent again though the new address has no hours and no photo.
    await kit.sql`
      UPDATE app.verification SET status = 'needs_information', requested_items = '["branch_photo"]'::jsonb,
                                  reason = 'Photo illisible' WHERE merchant_id = ${boutique.merchantId}`;
    kit.clock.advance(1000);
    expect((await submit(kit, boutique.owner.access, boutique.merchantId)).statusCode).toBe(201);
    // Sent again, the file still doesn't judge it.
    expect((await branch(boutique, later))["check_state"]).toBe("to_send");
  });
});

describe("submitBranchCheck (M02, M20)", () => {
  it("names what's missing, in order, and writes nothing", async () => {
    const boutique = await approvedShop();
    const closing = (await places.zone(cityId, true, `Dassasgho ${label()}`)).id;
    const later = await addLater(kit, boutique, closing, "Annexe");
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${closing}`;
    const answer = await sendCheck(kit, boutique.owner.access, later);
    expect(answer.statusCode).toBe(422);
    expect(answer.json<Json>()).toMatchObject({
      code: "VERIFICATION_INCOMPLETE",
      missing: ["branch_zone", "branch_hours", "branch_photo"],
    });
    expect(await kit.sql`SELECT 1 FROM app.branch_check WHERE branch_id = ${later}`).toHaveLength(0);
  });

  it("sends it: the check, the branch and the shop read it so, its history keeps the sender and the note", async () => {
    const boutique = await approvedShop();
    const later = await readyLater(boutique);
    const answer = await sendCheck(kit, boutique.owner.access, later, {
      document_upload_ids: [],
      note: "À côté du marché.",
    });
    expect(answer.statusCode).toBe(201);
    const check = answer.json<Json>();
    expect(check).toEqual({
      branch: expect.objectContaining({ id: later, merchant_id: boutique.merchantId }) as Json,
      state: "submitted",
      requested_items: [],
      submitted_at: nowIso(),
      version: 1,
    });
    expect(await checks(boutique)).toEqual([check]);
    expect((await branch(boutique, later))["check_state"]).toBe("submitted");
    expect(
      await kit.sql`SELECT state, by_party, actor_id, note, version FROM app.branch_check_step WHERE branch_id = ${later}`,
    ).toEqual([
      { state: "submitted", by_party: "merchant", actor_id: boutique.owner.id, note: "À côté du marché.", version: 1 },
    ]);
  });

  it("doesn't wait for Studio's answer on the shop's file, but refuses once that file is refused", async () => {
    const boutique = await shop(kit, zone.id, [rizId]);
    await withPhoto(kit, boutique);
    expect((await submit(kit, boutique.owner.access, boutique.merchantId)).statusCode).toBe(201);
    const [one, two] = [await readyLater(boutique), await readyLater(boutique)];
    expect((await sendCheck(kit, boutique.owner.access, one)).statusCode).toBe(201);
    await kit.sql`UPDATE app.verification SET status = 'rejected' WHERE merchant_id = ${boutique.merchantId}`;
    const refused = await sendCheck(kit, boutique.owner.access, two);
    expect([refused.statusCode, refused.json<Json>()["code"]]).toEqual([409, "STATE_CONFLICT"]);
  });

  it("is sent once: neither while Studio looks, nor once it has answered; again only when Studio asked, with what it asked", async () => {
    const boutique = await approvedShop();
    const later = await readyLater(boutique);
    expect((await sendCheck(kit, boutique.owner.access, later)).statusCode).toBe(201);
    expect((await sendCheck(kit, boutique.owner.access, later)).json<Json>()["code"]).toBe("STATE_CONFLICT");
    await askFor(later, ["branch_document"]);
    expect(await checks(boutique)).toMatchObject([
      { state: "needs_information", requested_items: ["branch_document"], reason: "Photo illisible", version: 2 },
    ]);
    const without = await sendCheck(kit, boutique.owner.access, later);
    expect(without.json<Json>()).toMatchObject({ code: "VERIFICATION_INCOMPLETE", missing: ["branch_document"] });
    const document = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "verification_document");
    kit.clock.advance(1000);
    const again = await sendCheck(kit, boutique.owner.access, later, { document_upload_ids: [document] });
    expect(again.statusCode).toBe(201);
    expect(again.json<Json>()).toMatchObject({ state: "submitted", requested_items: [], version: 3 });
    expect(again.json<Json>()["reason"]).toBeUndefined();
    expect(
      await kit.sql`SELECT branch_id, merchant_id FROM app.branch_check_document WHERE upload_id = ${document}`,
    ).toEqual([{ branch_id: later, merchant_id: boutique.merchantId }]);
    for (const state of ["approved", "rejected"]) {
      const other = await readyLater(boutique);
      await sendCheck(kit, boutique.owner.access, other);
      await kit.sql`
        UPDATE app.branch_check SET state = ${state}, reason = ${state === "rejected" ? "Pas une boutique" : null},
                                    decided_at = submitted_at, version = version + 1 WHERE branch_id = ${other}`;
      expect((await sendCheck(kit, boutique.owner.access, other)).json<Json>()["code"]).toBe("STATE_CONFLICT");
    }
  });

  it("refuses a document that isn't the caller's own, this shop's, ready, or was sent before, with the file or with an address", async () => {
    const boutique = await approvedShop();
    const rival = await approvedShop();
    const [later, other] = [await readyLater(boutique), await readyLater(boutique)];
    const plant = (merchantId: string, userId: string, extra = {}) =>
      plantUpload(kit, merchantId, userId, "verification_document", extra);
    const withFile = await plant(boutique.merchantId, boutique.owner.id);
    await kit.sql`UPDATE app.verification SET status = 'needs_information', permitted_activities = '{}', requested_items = '["identity_document"]'::jsonb,
                                              reason = 'Illisible' WHERE merchant_id = ${boutique.merchantId}`;
    await withPhoto(kit, boutique);
    expect(
      (
        await submit(kit, boutique.owner.access, boutique.merchantId, {
          documents: [{ upload_id: withFile, kind: "identity_document" }],
        })
      ).statusCode,
    ).toBe(201);
    const withAddress = await plant(boutique.merchantId, boutique.owner.id);
    expect(
      (await sendCheck(kit, boutique.owner.access, other, { document_upload_ids: [withAddress] })).statusCode,
    ).toBe(201);
    const photo = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "branch_photo");
    const manager = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
    for (const id of [
      uid("upl"),
      await plant(rival.merchantId, rival.owner.id),
      await plant(boutique.merchantId, manager.id),
      withFile,
      withAddress,
      photo,
    ]) {
      const answer = await sendCheck(kit, boutique.owner.access, later, { document_upload_ids: [id] });
      expect([answer.statusCode, answer.json<Json>()]).toMatchObject([
        404,
        { code: "NOT_FOUND", param: "document_upload_ids" },
      ]);
    }
    const pending = await plant(boutique.merchantId, boutique.owner.id, { status: "processing" });
    const answer = await sendCheck(kit, boutique.owner.access, later, { document_upload_ids: [pending] });
    expect(answer.json<Json>()).toMatchObject({ code: "MEDIA_NOT_READY", param: "document_upload_ids" });
    expect((await branch(boutique, later))["check_state"]).toBe("to_send");
    // Nor may the file name one an address was sent with.
    await kit.sql`UPDATE app.verification SET status = 'needs_information', permitted_activities = '{}', requested_items = '["identity_document"]'::jsonb,
                                              reason = 'Illisible' WHERE merchant_id = ${boutique.merchantId}`;
    const file = await submit(kit, boutique.owner.access, boutique.merchantId, {
      documents: [{ upload_id: withAddress, kind: "identity_document" }],
    });
    expect(file.json<Json>()).toMatchObject({ code: "NOT_FOUND", param: "documents" });
    // Nor prove with it an address the file doesn't judge: that address's own check asks for it.
    const proof = await plant(boutique.merchantId, boutique.owner.id);
    const about = (branchId: string) =>
      submit(kit, boutique.owner.access, boutique.merchantId, {
        documents: [{ upload_id: proof, kind: "branch_document", branch_id: branchId }],
      });
    expect((await about(later)).json<Json>()).toMatchObject({ code: "NOT_FOUND", param: "documents" });
    expect((await about(boutique.branchId)).json<Json>()["code"]).toBe("VERIFICATION_INCOMPLETE");
  });

  it("is the owner's alone: another shop's owner, a member of the staff and a stranger read what a missing address answers (T7)", async () => {
    const boutique = await approvedShop();
    const rival = await approvedShop();
    const later = await readyLater(boutique);
    const missing = comparable(await sendCheck(kit, rival.owner.access, uid("brn")));
    expect(missing["status"]).toBe(404);
    const manager = await staff(kit, boutique.merchantId, later, "manager");
    // Someone who works at the shop's first address alone, too: they read nothing of the others (spec §18).
    const cashier = await staff(kit, boutique.merchantId, boutique.branchId, "cashier");
    for (const who of [rival.owner, cashier, manager]) {
      const answer = await sendCheck(kit, who.access, later);
      expect(answer.statusCode).toBe(who === manager ? 403 : 404);
      if (who !== manager) expect(comparable(answer)).toEqual(missing);
      // Neither learns from a missing header that the address is there.
      expect((await sendCheck(kit, who.access, later, undefined, null)).statusCode).toBe(answer.statusCode);
    }
    expect((await sendCheck(kit, undefined, later)).statusCode).toBe(401);
    // Whoever works there reads the address and where its check stands, never what Studio wrote.
    expect((await sendCheck(kit, boutique.owner.access, later)).statusCode).toBe(201);
    await askFor(later, ["branch_photo"]);
    // The first address's cashier isn't told of the other one, nor that it has a check.
    const elsewhere = await kit.get("/v1/me/pro", cashier.access);
    expect(elsewhere.json<{ branches: Json[] }>().branches).toHaveLength(1);
    for (const word of [later, "check_state"]) expect(elsewhere.body).not.toContain(word);
    expect(JSON.stringify(await checks(boutique))).toContain("Photo illisible");
    for (const role of ["manager", "sales_clerk", "cashier", "finance"] as const) {
      const who = await staff(kit, boutique.merchantId, later, role);
      const read = await kit.get(`/v1/branches/${later}`, who.access);
      expect(read.json<Json>()["check_state"], role).toBe("needs_information");
      expect(read.body, role).not.toContain("Photo illisible");
      const context = await kit.get("/v1/me/pro", who.access);
      expect(context.json<{ branches: Json[] }>().branches, role).toEqual([
        expect.objectContaining({ check_state: "needs_information", roles: [role] }),
      ]);
      expect(context.body, role).not.toContain("Photo illisible");
      expect((await kit.get(`/v1/merchants/${boutique.merchantId}`, who.access)).statusCode, role).toBe(403);
    }
  });

  it("tells a refused address from the same one added again, in the list of the shop's addresses (getMyPro)", async () => {
    const boutique = await approvedShop();
    const refused = await readyLater(boutique);
    expect((await sendCheck(kit, boutique.owner.access, refused)).statusCode).toBe(201);
    await kit.sql`
      UPDATE app.branch_check SET state = 'rejected', reason = 'Introuvable', decided_at = submitted_at, version = version + 1
      WHERE branch_id = ${refused}`;
    const { name } = await branch(boutique, refused);
    const again = await addLater(kit, boutique, zone.id, name as string);
    const { branches } = (await kit.get("/v1/me/pro", boutique.owner.access)).json<{ branches: Json[] }>();
    const states = new Map(branches.map((one) => [(one["branch"] as Json)["id"], one["check_state"]]));
    expect(states).toEqual(
      new Map([
        [boutique.branchId, undefined],
        [refused, "rejected"],
        [again, "to_send"],
      ]),
    );
    // The first address, judged with the shop's file, has no such word.
    expect(branches.filter((one) => "check_state" in one)).toHaveLength(2);
  });

  it("answers a repeated key as it did, refuses it with another body, and needs one (T54)", async () => {
    const boutique = await approvedShop();
    const later = await readyLater(boutique);
    expect((await sendCheck(kit, boutique.owner.access, later, undefined, null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
    const key = randomUUID();
    const first = await sendCheck(kit, boutique.owner.access, later, { document_upload_ids: [] }, key);
    expect(first.statusCode).toBe(201);
    const replayed = await sendCheck(kit, boutique.owner.access, later, { document_upload_ids: [] }, key);
    expect([replayed.statusCode, replayed.json<Json>()]).toEqual([201, first.json<Json>()]);
    const changed = await sendCheck(kit, boutique.owner.access, later, { document_upload_ids: [], note: "Autre" }, key);
    expect([changed.statusCode, changed.json<Json>()["code"]]).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    expect(await kit.sql`SELECT 1 FROM app.branch_check_step WHERE branch_id = ${later}`).toHaveLength(1);
  });

  it("takes one of two sendings at once (T54)", async () => {
    const boutique = await approvedShop();
    const later = await readyLater(boutique);
    const both = await Promise.all([1, 2].map(() => sendCheck(kit, boutique.owner.access, later)));
    expect(both.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    expect(await kit.sql`SELECT 1 FROM app.branch_check_step WHERE branch_id = ${later}`).toHaveLength(1);
  });
});

describe("the zone of an address still to be judged (updateBranch)", () => {
  it("moves to another open zone, with the city's id, until it's sent; and again once Studio asks", async () => {
    const boutique = await approvedShop();
    const later = await readyLater(boutique);
    const moved = await patchBranch(kit, boutique.owner.access, later, { zone_id: pissy.id });
    expect(moved.statusCode).toBe(200);
    expect(moved.json<Json>()["zone"]).toEqual({ id: pissy.id, name: pissy.name });
    expect((await sendCheck(kit, boutique.owner.access, later)).statusCode).toBe(201);
    const refused = await patchBranch(kit, boutique.owner.access, later, { zone_id: zone.id });
    expect([refused.statusCode, refused.json<Json>()]).toMatchObject([
      409,
      { code: "STATE_CONFLICT", param: "zone_id" },
    ]);
    // The same zone again is no change, whoever is looking.
    const same = await patchBranch(kit, boutique.owner.access, later, { zone_id: pissy.id });
    expect([same.statusCode, same.json<Json>()["version"]]).toEqual([200, moved.json<Json>()["version"]]);
    await askFor(later, ["branch_zone"]);
    expect((await patchBranch(kit, boutique.owner.access, later, { zone_id: zone.id })).statusCode).toBe(200);
  });

  it("moves an address judged with the file while that's a draft or needs information, never once it's sent or approved", async () => {
    const boutique = await shop(kit, zone.id, [rizId]);
    await withPhoto(kit, boutique);
    expect((await patchBranch(kit, boutique.owner.access, boutique.branchId, { zone_id: pissy.id })).statusCode).toBe(
      200,
    );
    expect((await submit(kit, boutique.owner.access, boutique.merchantId)).statusCode).toBe(201);
    const move = (zoneId: string) => patchBranch(kit, boutique.owner.access, boutique.branchId, { zone_id: zoneId });
    expect((await move(zone.id)).json<Json>()["code"]).toBe("STATE_CONFLICT");
    await kit.sql`UPDATE app.verification SET status = 'needs_information', requested_items = '["branch_zone"]'::jsonb,
                                              reason = 'Mauvais secteur' WHERE merchant_id = ${boutique.merchantId}`;
    expect((await move(zone.id)).statusCode).toBe(200);
    for (const status of ["approved", "restricted", "rejected"]) {
      await kit.sql`UPDATE app.verification SET status = ${status}, requested_items = '[]'::jsonb,
                                                reason = CASE WHEN ${status} = 'approved' THEN NULL ELSE 'Motif' END,
                                                permitted_activities = CASE WHEN ${status} IN ('approved', 'restricted')
                                                  THEN ARRAY['answer_requests'] ELSE '{}'::text[] END
                    WHERE merchant_id = ${boutique.merchantId}`;
      expect((await move(pissy.id)).json<Json>()["code"]).toBe("STATE_CONFLICT");
    }
  });

  it("refuses a closed zone or one that isn't there", async () => {
    const boutique = await approvedShop();
    const later = await addLater(kit, boutique, zone.id, "Annexe");
    const closed = (await places.zone(cityId, false, `Fermée ${label()}`)).id;
    for (const id of [closed, uid("zone")]) {
      const answer = await patchBranch(kit, boutique.owner.access, later, { zone_id: id });
      expect(answer.json<Json>()).toMatchObject({ code: "ZONE_NOT_ACTIVE", param: "zone_id" });
    }
  });

  it("makes Studio's page out of date when the address changes while it's being looked at, and at no other time", async () => {
    const boutique = await approvedShop();
    const later = await readyLater(boutique);
    await sendCheck(kit, boutique.owner.access, later);
    const version = async () =>
      (await kit.sql<{ version: number }[]>`SELECT version FROM app.branch_check WHERE branch_id = ${later}`)[0]
        ?.version;
    expect(await version()).toBe(1);
    expect((await patchBranch(kit, boutique.owner.access, later, { landmark: "Face au marché" })).statusCode).toBe(200);
    expect(await version()).toBe(2);
    await patchBranch(kit, boutique.owner.access, later, { landmark: "Face au marché" });
    expect(await version()).toBe(2);
    await kit.sql`UPDATE app.branch_check SET state = 'approved', decided_at = submitted_at, version = 3 WHERE branch_id = ${later}`;
    await patchBranch(kit, boutique.owner.access, later, { landmark: "Face à la pharmacie" });
    expect(await version()).toBe(3);
  });
});

describe("what an address may do meanwhile", () => {
  it("is prepared like any other: staff, hours, photos; its own preview says it isn't public until its check is approved", async () => {
    const boutique = await approvedShop();
    const later = await readyLater(boutique);
    const published = async () =>
      (await kit.get(`/v1/branches/${later}/storefront-preview`, boutique.owner.access)).json<Json>()["published"];
    expect(await published()).toBe(false);
    await checkApproved(kit, later);
    expect(await published()).toBe(true);
    const plain = await addBranch(kit, boutique, zone.id, "Encore une");
    expect((await branch(boutique, plain))["check_state"]).toBe("to_send");
  });
});
