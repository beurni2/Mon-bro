// A shop's proposals of a missing product (proposeVariant, listCatalogProposals; spec §6, §18; M07;
// ADR-010; T7, T13, T20, T54; docs/plans/stage-1-catalog.md section 2): who may propose from which
// branch, the replay and the changed body, the text that becomes a public label, the category, the
// photos, and who reads the proposals back.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeKit, type Json } from "../identity/kit.ts";
import { buyer, call, label, Places } from "../geography/places.ts";
import { addBranch, comparable, plantUpload, shop, staff, type Person, type Shop } from "../pro/shops.ts";
import { plantVariant } from "./variants.ts";

const kit = makeKit();
const places = new Places(kit);
let boutique: Shop;
let rival: Shop;
let annexe: string;
let manager: Person;
let clerk: Person;
let cashier: Person;
let finance: Person;
let annexeClerk: Person;
let category: string;
let closedCategory: string;

beforeAll(async () => {
  const tag = label();
  const city = await places.locality(true);
  const zone = await places.zone(city.id, true, `Gounghin ${tag}`);
  category = (await places.category(true, undefined, `Riz ${tag}`)).id;
  closedCategory = (await places.category(false, undefined, `Fermé ${tag}`)).id;
  boutique = await shop(kit, zone.id, [category]);
  rival = await shop(kit, zone.id, [category], { business_name: "Wend Électronique" });
  annexe = await addBranch(kit, boutique, zone.id, `Annexe ${tag}`);
  manager = await staff(kit, boutique.merchantId, boutique.branchId, "manager");
  clerk = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk");
  cashier = await staff(kit, boutique.merchantId, boutique.branchId, "cashier");
  finance = await staff(kit, boutique.merchantId, boutique.branchId, "finance");
  annexeClerk = await staff(kit, boutique.merchantId, annexe, "sales_clerk");
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const proposed = (overrides: Json = {}): Json => ({
  category_id: category,
  product_name: "Riz parfumé",
  brand: "Marque du Marché",
  pack: { count: 1, container: "sac", size: { value: 25, unit: "kg" } },
  specs: [],
  ...overrides,
});

function propose(
  token: string | undefined,
  payload: Json,
  key: string | null = randomUUID(),
): Promise<LightMyRequestResponse> {
  return call(kit, "POST", "/v1/catalog/proposals", token, {
    payload,
    headers: key === null ? {} : { "idempotency-key": key },
  });
}

const body = (branchId: string, overrides: Json = {}): Json => ({
  branch_id: branchId,
  proposed: proposed(),
  ...overrides,
});

describe("proposing a missing product (proposeVariant)", () => {
  it("records the proposal as written, waiting for Studio, with the branch it came from", async () => {
    const answer = await propose(clerk.access, body(boutique.branchId, { note: "Nouveau fournisseur à Gounghin" }));
    expect(answer.statusCode).toBe(201);
    const proposal = answer.json<Json>();
    expect(proposal).toEqual({
      id: expect.stringMatching(/^cpr_/u) as string,
      branch: {
        id: boutique.branchId,
        merchant_id: boutique.merchantId,
        name: "Maison Awa",
        zone: { id: expect.any(String) as string, name: expect.any(String) as string },
      },
      proposed: proposed(),
      photos: [],
      status: "submitted",
      created_at: "2026-12-02T08:40:00.000Z",
      // Since slice 2d: its version, its condition (new when it names none), its exchanges with Studio;
      // no consent was given, so none is shown.
      version: 1,
      condition: "new",
      exchanges: [],
    });
    // The note is for Studio alone: it's kept, and the shop's answer doesn't carry it.
    const [row] = await kit.sql<{ note: string; proposer_id: string; equivalence_key: string }[]>`
      SELECT note, proposer_id, equivalence_key FROM app.catalog_proposal WHERE id = ${proposal["id"] as string}`;
    expect(row?.note).toBe("Nouveau fournisseur à Gounghin");
    expect(row?.proposer_id).toBe(clerk.id);
    expect(row?.equivalence_key).toBe(JSON.stringify(["riz parfume", "marque du marche", "", 1, "g:25000", []]));
  });

  it("comes from the owner at any branch, a manager or a sales clerk at theirs", async () => {
    expect((await propose(boutique.owner.access, body(annexe))).statusCode).toBe(201);
    expect((await propose(manager.access, body(boutique.branchId))).statusCode).toBe(201);
    expect((await propose(annexeClerk.access, body(annexe))).statusCode).toBe(201);
  });

  it("is refused to the branch's cashier and finance, and hidden from anyone else (T7, T20)", async () => {
    for (const person of [cashier, finance]) {
      const answer = await propose(person.access, body(boutique.branchId));
      expect(answer.statusCode).toBe(403);
      expect(answer.json<Json>()["code"]).toBe("FORBIDDEN");
    }
    const missing = await propose(rival.owner.access, body("brn_nothing_here"));
    expect(missing.statusCode).toBe(404);
    for (const person of [annexeClerk, rival.owner, await buyer(kit)]) {
      const hidden = await propose(person.access, body(boutique.branchId));
      expect(comparable(hidden)).toEqual(comparable(missing));
    }
    expect((await propose(undefined, body(boutique.branchId))).statusCode).toBe(401);
    const count =
      await kit.sql`SELECT 1 FROM app.catalog_proposal WHERE proposer_id = ANY(${[cashier.id, finance.id]})`;
    expect(count).toHaveLength(0);
  });

  it("answers a retry with the first answer, and a changed body with IDEMPOTENCY_MISMATCH (T54)", async () => {
    const key = randomUUID();
    const first = await propose(clerk.access, body(boutique.branchId), key);
    kit.clock.advance(60_000);
    const again = await propose(clerk.access, body(boutique.branchId), key);
    expect(again.statusCode).toBe(201);
    expect(again.body).toBe(first.body);
    const changed = await propose(clerk.access, body(boutique.branchId, { note: "Autre" }), key);
    expect(changed.statusCode).toBe(409);
    expect(changed.json<Json>()["code"]).toBe("IDEMPOTENCY_MISMATCH");
    const rows =
      await kit.sql`SELECT 1 FROM app.catalog_proposal WHERE request_id IS NOT NULL AND id = ${first.json<Json>()["id"] as string}`;
    expect(rows).toHaveLength(1);
  });

  it("refuses a retry once the grant has ended, as for a branch the caller never had", async () => {
    // The grant ends a minute from now; a minute and a second later, the same key is refused.
    const endsAt = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + 60_000).toISOString();
    const leaving = await staff(kit, boutique.merchantId, boutique.branchId, "sales_clerk", { endsAt });
    const key = randomUUID();
    expect((await propose(leaving.access, body(boutique.branchId), key)).statusCode).toBe(201);
    kit.clock.advance(61_000);
    const later = await propose(leaving.access, body(boutique.branchId), key);
    expect(later.statusCode).toBe(404);
    expect(later.json<Json>()["code"]).toBe("NOT_FOUND");
  });

  it("asks for the key only of someone who may propose from the branch (T7)", async () => {
    const keyless = await propose(clerk.access, body(boutique.branchId), null);
    expect(keyless.statusCode).toBe(422);
    expect(keyless.json<Json>()["param"]).toBe("Idempotency-Key");
    expect((await propose(rival.owner.access, body(boutique.branchId), null)).statusCode).toBe(404);
    expect((await propose(cashier.access, body(boutique.branchId), null)).statusCode).toBe(403);
  });

  it("refuses a phone number in what becomes the catalog's label, naming the field, after the policy (T13)", async () => {
    const number = "70 12 34 56";
    const cases: [Json, string][] = [
      [{ product_name: `Riz ${number}` }, "proposed.product_name"],
      [{ brand: `Marque ${number}` }, "proposed.brand"],
      [{ grade: `Grade ${number}` }, "proposed.grade"],
      [{ pack: { count: 1, container: `sac ${number}` } }, "proposed.pack.container"],
      [{ specs: [{ key: "taille", label: "Taille", value: number }] }, "proposed.specs"],
      [{ specs: [{ key: "taille", label: `Appelez ${number}`, value: "M" }] }, "proposed.specs"],
    ];
    for (const [overrides, param] of cases) {
      const answer = await propose(clerk.access, { branch_id: boutique.branchId, proposed: proposed(overrides) });
      expect(answer.statusCode).toBe(422);
      expect(answer.json<Json>()["param"]).toBe(param);
    }
    // Each field passes alone, but the label joins them: "Riz 70 · 12 34 56" holds a number there.
    const joined: Json[] = [
      { product_name: "Riz 70", brand: "12 34 56" },
      { brand: undefined, specs: [{ key: "ref", label: "Réf 70", value: "12 34 56" }] },
      { brand: "Lot 7012", pack: { count: 1, size: { value: 3456, unit: "g" } } },
    ];
    for (const overrides of joined) {
      const answer = await propose(clerk.access, { branch_id: boutique.branchId, proposed: proposed(overrides) });
      expect(answer.statusCode).toBe(422);
      expect(answer.json<Json>()["param"]).toBe("proposed");
    }
    // The note goes to Studio alone, where a number may help; it's not published.
    expect((await propose(clerk.access, body(boutique.branchId, { note: `Appelez le ${number}` }))).statusCode).toBe(
      201,
    );
    // A competitor sending the same learns nothing from the refusal's field (T7).
    const hidden = await propose(rival.owner.access, {
      branch_id: boutique.branchId,
      proposed: proposed({ product_name: `Riz ${number}` }),
    });
    expect(hidden.statusCode).toBe(404);
  });

  it("refuses two specs with one key, and a name with nothing to find", async () => {
    const twice = await propose(clerk.access, {
      branch_id: boutique.branchId,
      proposed: proposed({
        specs: [
          { key: "taille", label: "Taille", value: "M" },
          { key: "taille", label: "Taille", value: "L" },
        ],
      }),
    });
    expect(twice.json<Json>()["param"]).toBe("proposed.specs");
    const empty = await propose(clerk.access, {
      branch_id: boutique.branchId,
      proposed: proposed({ product_name: "—" }),
    });
    expect(empty.statusCode).toBe(422);
    expect(empty.json<Json>()["param"]).toBe("proposed.product_name");
    // A brand, a grade, a container or a spec with nothing to compare would key as none at all.
    const blank: [Json, string][] = [
      [{ brand: "—" }, "proposed.brand"],
      [{ grade: "***" }, "proposed.grade"],
      [{ pack: { count: 1, container: "·" } }, "proposed.pack.container"],
      [{ specs: [{ key: "taille", label: "Taille", value: "—" }] }, "proposed.specs"],
    ];
    for (const [overrides, param] of blank) {
      const answer = await propose(clerk.access, { branch_id: boutique.branchId, proposed: proposed(overrides) });
      expect(answer.statusCode).toBe(422);
      expect(answer.json<Json>()["param"]).toBe(param);
    }
  });

  it("refuses what the catalog couldn't keep: a count past the database's, a label or key too long", async () => {
    const huge = await propose(clerk.access, {
      branch_id: boutique.branchId,
      proposed: proposed({ pack: { count: 2_147_483_648 } }),
    });
    expect(huge.statusCode).toBe(422);
    expect(huge.json<Json>()["param"]).toBe("proposed.pack.count");
    // Twenty specs at the contract's longest make a label past 2 000 characters.
    const specs = Array.from({ length: 20 }, (_, at) => ({
      key: `spec_${String.fromCharCode(97 + at)}`,
      label: `Caractéristique ${String.fromCharCode(97 + at)}`.padEnd(40, "e"),
      value: "Valeur longue ".repeat(6).slice(0, 80).trim(),
    }));
    const long = await propose(clerk.access, { branch_id: boutique.branchId, proposed: proposed({ specs }) });
    expect(long.statusCode).toBe(422);
    expect(long.json<Json>()["param"]).toBe("proposed");
    // Ten of them fit.
    expect(
      (await propose(clerk.access, { branch_id: boutique.branchId, proposed: proposed({ specs: specs.slice(0, 10) }) }))
        .statusCode,
    ).toBe(201);
  });

  it("refuses a category that isn't offered, as missing, naming it", async () => {
    for (const id of [closedCategory, "cat_nothing_here"]) {
      const answer = await propose(clerk.access, {
        branch_id: boutique.branchId,
        proposed: proposed({ category_id: id }),
      });
      expect(answer.statusCode).toBe(404);
      expect(answer.json<Json>()["param"]).toBe("proposed.category_id");
    }
  });
});

describe("a proposal's photos (photo_upload_ids)", () => {
  it("attaches the caller's own ready catalog photos in order, each with a read URL, an hour long", async () => {
    const first = await plantUpload(kit, boutique.merchantId, manager.id, "catalog_photo");
    const second = await plantUpload(kit, boutique.merchantId, manager.id, "catalog_photo", {
      contentType: "image/png",
      width: 640,
      height: 480,
    });
    const answer = await propose(manager.access, body(boutique.branchId, { photo_upload_ids: [second, first] }));
    expect(answer.statusCode).toBe(201);
    const photos = answer.json<{ photos: { id: string; url: string; width: number; height: number }[] }>().photos;
    expect(photos.map((photo) => [photo.id, photo.width, photo.height])).toEqual([
      [second, 640, 480],
      [first, 1200, 900],
    ]);
    for (const photo of photos) {
      expect(kit.storage.readSigned(photo.url)).toEqual({ name: `monbro-private/checked/${photo.id}`, seconds: 3600 });
    }
    // The receipt keeps the answer without its URLs; a replay signs anew.
    const [stored] = await kit.sql<{ answer: string }[]>`
      SELECT answer FROM app.idempotency_record WHERE operation_id = 'proposeVariant' AND answer LIKE ${`%${first}%`}`;
    expect(stored?.answer).not.toContain('"url');
  });

  it("refuses another's upload, another merchant's, a branch photo, one already attached or discarded, as missing", async () => {
    const owners = await plantUpload(kit, boutique.merchantId, boutique.owner.id, "catalog_photo");
    const rivals = await plantUpload(kit, rival.merchantId, rival.owner.id, "catalog_photo");
    const branchPhoto = await plantUpload(kit, boutique.merchantId, manager.id, "branch_photo");
    const used = await plantUpload(kit, boutique.merchantId, manager.id, "catalog_photo");
    expect((await propose(manager.access, body(boutique.branchId, { photo_upload_ids: [used] }))).statusCode).toBe(201);
    const discarded = await plantUpload(kit, boutique.merchantId, manager.id, "catalog_photo");
    await kit.sql`UPDATE app.upload SET status = 'discarded', discarded_at = '2026-12-03T09:00:00Z' WHERE id = ${discarded}`;
    for (const id of [owners, rivals, branchPhoto, used, discarded, "upl_nothing_here"]) {
      const answer = await propose(manager.access, body(boutique.branchId, { photo_upload_ids: [id] }));
      expect(answer.statusCode).toBe(404);
      expect(answer.json<Json>()["param"]).toBe("photo_upload_ids");
    }
  });

  it("answers MEDIA_NOT_READY for a photo still being checked or refused", async () => {
    for (const status of ["pending", "processing", "rejected"] as const) {
      const photo = await plantUpload(kit, boutique.merchantId, manager.id, "catalog_photo", { status });
      const answer = await propose(manager.access, body(boutique.branchId, { photo_upload_ids: [photo] }));
      expect(answer.statusCode).toBe(409);
      expect(answer.json<Json>()).toMatchObject({ code: "MEDIA_NOT_READY", param: "photo_upload_ids" });
    }
  });

  it("refuses a photo from someone who may no longer make one: a sales clerk's, made before (ADR-010)", async () => {
    const photo = await plantUpload(kit, boutique.merchantId, clerk.id, "catalog_photo");
    const answer = await propose(clerk.access, body(boutique.branchId, { photo_upload_ids: [photo] }));
    expect(answer.statusCode).toBe(404);
    expect(answer.json<Json>()["param"]).toBe("photo_upload_ids");
  });

  it("leaves a photo on one proposal when two race for it", async () => {
    const photo = await plantUpload(kit, boutique.merchantId, manager.id, "catalog_photo");
    const answers = await Promise.all([
      propose(manager.access, body(boutique.branchId, { photo_upload_ids: [photo] })),
      propose(manager.access, body(boutique.branchId, { photo_upload_ids: [photo] })),
    ]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 404]);
    const rows = await kit.sql`SELECT 1 FROM app.catalog_proposal_photo WHERE upload_id = ${photo}`;
    expect(rows).toHaveLength(1);
  });
});

describe("reading a merchant's proposals (listCatalogProposals)", () => {
  const list = (token: string, query: Record<string, string> = {}, merchantId = boutique.merchantId) =>
    kit.app.inject({
      method: "GET",
      url: `/v1/merchants/${merchantId}/catalog-proposals`,
      query,
      headers: { authorization: `Bearer ${token}` },
    });

  it("shows the owner every branch's, newest first, and the other staff their own branch's", async () => {
    const fresh = await shop(kit, (await places.zone((await places.locality(true)).id, true)).id, [category]);
    const second = await addBranch(
      kit,
      fresh,
      (
        await kit.sql<{ zone_id: string }[]>`
      SELECT zone_id FROM app.branch WHERE id = ${fresh.branchId}`
      )[0]?.zone_id ?? "",
      `Second ${label()}`,
    );
    const freshCashier = await staff(kit, fresh.merchantId, fresh.branchId, "cashier");
    const ids: string[] = [];
    for (const branch of [fresh.branchId, second, fresh.branchId]) {
      kit.clock.advance(1_000);
      const answer = await propose(
        fresh.owner.access,
        body(branch, { proposed: proposed({ product_name: `Mil ${label()}` }) }),
      );
      ids.push(answer.json<Json>()["id"] as string);
    }
    const listed = await list(fresh.owner.access, {}, fresh.merchantId);
    expect(listed.statusCode, listed.body).toBe(200);
    const owner = listed.json<{ items: Json[] }>().items;
    expect(owner.map((item) => item["id"])).toEqual([ids[2], ids[1], ids[0]]);
    const theirs = await list(freshCashier.access, {}, fresh.merchantId);
    expect(theirs.statusCode).toBe(200);
    expect(theirs.json<{ items: Json[] }>().items.map((item) => item["id"])).toEqual([ids[2], ids[0]]);
    // Paged by the last one's id.
    const page = (await list(fresh.owner.access, { limit: "2" }, fresh.merchantId)).json<{
      items: Json[];
      next_cursor: string;
    }>();
    expect(page.items.map((item) => item["id"])).toEqual([ids[2], ids[1]]);
    expect(page.next_cursor).toBe(ids[1]);
    const next = (await list(fresh.owner.access, { limit: "2", cursor: page.next_cursor }, fresh.merchantId)).json<{
      items: Json[];
      next_cursor?: string;
    }>();
    expect(next.items.map((item) => item["id"])).toEqual([ids[0]]);
    expect(next.next_cursor).toBeUndefined();
    // A cursor at a branch the caller can't read is no cursor.
    expect((await list(freshCashier.access, { cursor: ids[1] ?? "" }, fresh.merchantId)).statusCode).toBe(422);
  });

  it("shows a rejection's reason, never an accept's note or the note to Studio", async () => {
    const rejected = (await propose(clerk.access, body(boutique.branchId, { note: "Pour Studio" }))).json<Json>();
    const accepted = (await propose(clerk.access, body(boutique.branchId))).json<Json>();
    await kit.sql`
      UPDATE app.catalog_proposal SET status = 'rejected', reason = 'Précisez le poids du sac.', decided_by = 'usr_x',
             decided_at = '2026-12-02T10:00:00Z', version = 2
      WHERE id = ${rejected["id"] as string}`;
    const variant = await plantVariant(kit, category, { productName: `Riz ${label()}`, pack: { count: 1 }, specs: [] });
    await kit.sql`
      UPDATE app.catalog_proposal SET status = 'matched', variant_id = ${variant.id}, reason = 'Note interne',
             decided_by = 'usr_x', decided_at = '2026-12-02T10:00:00Z', version = 2, as_described = false,
             registration = 'no_consent'
      WHERE id = ${accepted["id"] as string}`;
    const items = (await list(clerk.access, { limit: "100" })).json<{ items: Json[] }>().items;
    const shown = items.find((item) => item["id"] === rejected["id"]);
    expect(shown).toMatchObject({
      status: "rejected",
      reason: "Précisez le poids du sac.",
      decided_at: "2026-12-02T10:00:00.000Z",
    });
    expect(items.find((item) => item["id"] === accepted["id"])).toMatchObject({
      status: "matched",
      variant: { id: variant.id, label: variant.label },
    });
    expect(JSON.stringify(items)).not.toContain("Pour Studio");
    expect(JSON.stringify(items)).not.toContain("Note interne");
  });

  it("is hidden from anyone who reads none of the merchant's branches (T7)", async () => {
    const missing = await list(rival.owner.access, {}, "mer_nothing_here");
    expect(missing.statusCode).toBe(404);
    for (const person of [rival.owner, await buyer(kit)]) {
      expect(comparable(await list(person.access))).toEqual(comparable(missing));
    }
  });
});
