// A shop's own photos of a product it sells, three at most, beside the catalog's (ADR-104, FQ168; M07, B05, B11, S04;
// T6 to T9, T14, T24, T52, T54, T65, T71; docs/plans/stage-6-own-photos.md, "Tests"): each save and each refusal;
// their public copies made, found by buyers beside the price, and removed; an offer without them; and Studio's report,
// with what its decision takes off.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { ensureBranchPhotoCopies } from "@monbro/api/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Counter, idOf, items, keyed, made, type Seller, type Who } from "../counter/counter.ts";
import { buyer, call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices, HOUR_MS } from "../pro/daily-prices.ts";
import { addBranch, verify } from "../pro/shops.ts";
import { OwnPhotos } from "./own-photos.ts";
import { Recorder } from "./recordings.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);
const photos = new OwnPhotos(kit);
const recorder = new Recorder(kit);
const NOTE = "Livré avec sa télécommande et ses deux piles.";
const AT = "details.photo_upload_ids";

beforeAll(async () => {
  await daily.setUp();
});
beforeEach(() => {
  kit.storage.beforeCall = undefined;
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const instant = (ms = 0) => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();
const codeOf = (answer: LightMyRequestResponse) => {
  const body = answer.json<Json>();
  return [answer.statusCode, body["code"], ...(body["param"] === undefined ? [] : [body["param"]])];
};

async function line(at: Seller, variantId: string, who: Who = at.owner, condition = "new"): Promise<Json> {
  const answer = await call(kit, "GET", `/v1/branches/${at.branchId}/products/${variantId}`, who.access);
  if (answer.statusCode !== 200) throw new Error(`product-photos: the page answered ${answer.body}`);
  const found = (answer.json<Json>()["lines"] as Json[]).find((each) => each["condition"] === condition);
  if (found === undefined) throw new Error("product-photos: no such line");
  return found;
}
const versionAt = async (at: Seller, variantId: string, condition = "new") =>
  ((await line(at, variantId, at.owner, condition))["registration"] as Json | undefined)?.["version"] ?? 0;

async function saving(
  at: Seller,
  variantId: string,
  details: Json,
  { who = at.owner, key = randomUUID(), more = {} }: { who?: Who; key?: string; more?: Json } = {},
): Promise<LightMyRequestResponse> {
  const { condition = "new", expected_version = await versionAt(at, variantId, condition as string) } = more;
  return call(kit, "POST", `/v1/branches/${at.branchId}/product-saves`, who.access, {
    payload: { ...more, variant_id: variantId, condition, expected_version, details },
    headers: keyed(key),
  });
}
const saved = async (at: Seller, variantId: string, details: Json, more: Json = {}): Promise<Json> =>
  made(await saving(at, variantId, details, { more }))["details"] as Json;

/** The photos' ids, in the order an answer gives them. */
const idsIn = (details: unknown) =>
  (((details as Json | undefined)?.["photos"] ?? []) as Json[]).map((photo) => photo["upload_id"]);

/** What anyone reads beside the shop's price: undefined without a price there, null without details. */
async function beside(at: Seller & { zoneId: string }, variantId: string): Promise<Json | null | undefined> {
  const answer = await call(kit, "GET", `/v1/daily-prices/${variantId}?zone_id=${at.zoneId}`, undefined);
  const [price] = answer.json<Json>()["prices"] as Json[];
  return price === undefined ? undefined : ((price["details"] ?? null) as Json | null);
}

/** A shop with a price of the day on a fresh product, these photos on it, and their public copies. */
async function selling(count = 2, details: Json = {}) {
  const rice = await daily.pack();
  const at = await daily.shop([]);
  const ids = await photos.sent(at, count);
  const said = await saved(at, rice, { ...details, photo_upload_ids: ids }, { price: PRICED, expected_version: 0 });
  await photos.copies();
  return { at, rice, ids, details: said };
}
const PRICED = { amount_xof: 15_000, expected_version: 0 };

/** All the details the product had at the branch, the oldest first, each with its photos in order. */
const kept = (at: Seller, variantId: string) =>
  kit.sql<{ id: string; note: string | null; photos: string[]; ended: boolean; hidden: boolean }[]>`
    SELECT d.id, d.note, d.ended_at IS NOT NULL AS ended, d.hidden_at IS NOT NULL AS hidden,
           ARRAY(SELECT x.upload_id FROM app.product_photo x WHERE x.details_id = d.id ORDER BY x.position) AS photos
    FROM app.product_details d JOIN app.branch_product p ON p.id = d.registration_id
    WHERE p.branch_id = ${at.branchId} AND p.variant_id = ${variantId} ORDER BY d.saved_at, d.id`;

describe("a shop adds its own photos to a product (saveBranchProduct `details.photo_upload_ids`; M07)", () => {
  it("keeps them in order, signed for its staff alone, at once", async () => {
    const at = await daily.shop([]);
    const rice = await daily.pack();
    const [one, two, three] = (await photos.sent(at, 3)) as [string, string, string];
    const said = await saved(at, rice, { photo_upload_ids: [two, one, three] });
    const photo = (id: string) => ({
      upload_id: id,
      url: expect.stringContaining(`/object/sign/monbro-private/checked/${id}?token=`) as unknown,
      small_url: expect.stringContaining(`/object/sign/monbro-private/small/${id}?token=`) as unknown,
      url_expires_at: instant((3_600 - 30) * 1_000),
      width: 1600,
      height: 1200,
    });
    const whole = {
      id: expect.stringMatching(/^pdt_/u) as unknown,
      photos: [photo(two), photo(one), photo(three)],
      saved_at: instant(),
    };
    expect(said).toEqual(whole);
    for (const who of [at.owner, await counter.cashier(at)])
      expect((await line(at, rice, who))["details"]).toEqual(whole);

    // Another of its staff may keep them and change their order; their words come with the same button.
    const clerk = await counter.clerk(at);
    const next = made(await saving(at, rice, { note: NOTE, photo_upload_ids: [one, three] }, { who: clerk }));
    expect(next["details"]).toMatchObject({ note: NOTE, photos: [{ upload_id: one }, { upload_id: three }] });
    expect((await kept(at, rice)).map((row) => [row.photos, row.ended])).toEqual(
      expect.arrayContaining([
        [[two, one, three], true],
        [[one, three], false],
      ]),
    );
  });

  it("leaves them as they are when a save doesn't say, and takes them all away for an empty list", async () => {
    const at = await daily.shop([]);
    const rice = await daily.pack();
    const ids = await photos.sent(at, 2);
    const first = await saved(at, rice, { note: NOTE, photo_upload_ids: ids });
    kit.clock.advance(60_000);
    // The same, said or not: nothing changes, not even when they were saved.
    for (const same of [{ note: NOTE }, { note: NOTE, photo_upload_ids: ids }]) {
      const answer = await saved(at, rice, same);
      expect([answer["id"], answer["saved_at"], idsIn(answer)]).toEqual([first["id"], first["saved_at"], ids]);
    }
    // An app that doesn't know them changes the words, then takes them away: the photos stay.
    expect(await saved(at, rice, { note: "Neuf" }).then((said) => [said["note"], idsIn(said)])).toEqual(["Neuf", ids]);
    expect(await saved(at, rice, {}).then((said) => [said["note"], idsIn(said)])).toEqual([undefined, ids]);
    // In another order they're other details.
    expect(idsIn(await saved(at, rice, { photo_upload_ids: [...ids].reverse() }))).toEqual([...ids].reverse());
    expect(await saved(at, rice, { photo_upload_ids: [] })).toBeUndefined();
    expect((await kept(at, rice)).filter((row) => !row.ended)).toEqual([]);
    expect(await kept(at, rice)).toHaveLength(4);
  });

  it("takes only a ready photo of the caller's for that shop, never saved before, and names the one it refuses", async () => {
    const at = await daily.shop([]);
    const rice = await daily.pack();
    const second = await daily.pack();
    const other = await daily.shop([]);
    const [good, usedOnce] = (await photos.sent(at, 2)) as [string, string];
    await saved(at, second, { photo_upload_ids: [usedOnce] });
    await saved(at, second, { photo_upload_ids: [] });
    const waiting = await photos.ticket(at, at.owner, false);
    const refused = await photos.ticket(at, at.owner, false);
    await kit.sql`UPDATE app.upload SET status = 'processing' WHERE id = ${refused}`;
    await kit.sql`UPDATE app.upload SET status = 'rejected', rejection = 'type' WHERE id = ${refused}`;
    const cases: [string, unknown[]][] = [
      [waiting, [409, "MEDIA_NOT_READY", `${AT}.1`]],
      [refused, [409, "MEDIA_NOT_READY", `${AT}.1`]],
      ["upl_nowhere", [404, "NOT_FOUND", `${AT}.1`]],
      [usedOnce, [404, "NOT_FOUND", `${AT}.1`]],
      [(await photos.sent(other))[0] ?? "", [404, "NOT_FOUND", `${AT}.1`]],
      [(await photos.sent(at, 1, await counter.clerk(at)))[0] ?? "", [404, "NOT_FOUND", `${AT}.1`]],
      // A recording isn't one.
      [await recorder.recorded(at), [404, "NOT_FOUND", `${AT}.1`]],
    ];
    for (const [id, answer] of cases) {
      const said = await saving(at, rice, { note: NOTE, photo_upload_ids: [good, id] }, { more: { price: PRICED } });
      expect(codeOf(said), id).toEqual(answer);
    }
    // Four, or the same one twice, isn't a list of them.
    for (const list of [
      [good, "upl_b", "upl_c", "upl_d"],
      [good, good],
    ])
      expect((await saving(at, rice, { photo_upload_ids: list })).statusCode).toBe(422);
    // Nothing of any of those saves was kept: neither the product, nor its price, nor its note.
    expect(await line(at, rice)).toEqual({ condition: "new", price: { version: 0, current: false } });
    // One sent for the shop is any of its branches' to use, once.
    const elsewhere = { ...at, branchId: await addBranch(kit, at, at.zoneId, "Deuxième adresse") };
    expect(idsIn(await saved(elsewhere, rice, { photo_upload_ids: [good] }))).toEqual([good]);
    expect(codeOf(await saving(at, rice, { photo_upload_ids: [good] }))).toEqual([404, "NOT_FOUND", `${AT}.0`]);
  });

  it("answers the same key again with the same details, their addresses signed afresh and never kept", async () => {
    const at = await daily.shop([]);
    const rice = await daily.pack();
    const [id] = await photos.sent(at);
    const key = randomUUID();
    const more = { expected_version: 0 };
    const first = made(await saving(at, rice, { photo_upload_ids: [id] }, { key, more }))["details"] as Json;
    const again = made(await saving(at, rice, { photo_upload_ids: [id] }, { key, more }))["details"] as Json;
    expect([again["id"], idsIn(again)]).toEqual([first["id"], [id]]);
    expect((again["photos"] as Json[])[0]?.["url"]).not.toBe((first["photos"] as Json[])[0]?.["url"]);
    const receipts = await kit.sql<{ answer: string }[]>`
      SELECT answer FROM app.idempotency_record WHERE operation_id = 'saveBranchProduct' AND idempotency_key = ${key}`;
    expect(receipts).toHaveLength(1);
    expect(receipts[0]?.answer).toContain(id);
    expect(receipts[0]?.answer).not.toContain("https:");
    expect(await kept(at, rice)).toHaveLength(1);
  });

  it("refuses one for a product sold used, which has no price of the day to stand beside, and takes none there", async () => {
    const at = await daily.shop([]);
    const phone = await daily.pack({ conditions: ["new", "used"] });
    const [id] = await photos.sent(at);
    const used = { condition: "used" };
    expect(codeOf(await saving(at, phone, { note: NOTE, photo_upload_ids: [id] }, { more: used }))).toEqual([
      422,
      "INVALID_REQUEST",
      AT,
    ]);
    expect(await saved(at, phone, { note: NOTE, photo_upload_ids: [] }, used)).toMatchObject({ note: NOTE });
    expect(idsIn(await saved(at, phone, { photo_upload_ids: [id] }))).toEqual([id]);
  });

  it("gives one photo to one product, when two save it at once", async () => {
    const at = await daily.shop([]);
    const [rice, soap] = [await daily.pack(), await daily.pack()];
    const [id] = (await photos.sent(at)) as [string];
    const [first, second] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.upload WHERE id = ${id} FOR UPDATE`,
      () => saving(at, rice, { photo_upload_ids: [id] }, { more: { expected_version: 0 } }),
      () => saving(at, soap, { photo_upload_ids: [id] }, { more: { expected_version: 0 } }),
    );
    expect(idsIn(made(first)["details"])).toEqual([id]);
    expect(codeOf(second)).toEqual([404, "NOT_FOUND", `${AT}.0`]);
  });

  it("keeps a photo a product took, and removes one nobody took after a day", async () => {
    const at = await daily.shop([]);
    const rice = await daily.pack();
    const [taken, alone] = (await photos.sent(at, 2)) as [string, string];
    await saved(at, rice, { photo_upload_ids: [taken] });
    await saved(at, rice, { photo_upload_ids: [] });
    kit.clock.advance(25 * HOUR_MS);
    await recorder.sweep();
    expect(kit.storage.objects.has(`monbro-private/checked/${taken}`)).toBe(true);
    expect(kit.storage.objects.has(`monbro-private/checked/${alone}`)).toBe(false);
  });
});

describe("buyers see them beside the price of the day (compareDailyPrices, searchListedProducts; B05, B11)", () => {
  it("by their public copies, once made, in the shop's order, and never by their id", async () => {
    const rice = await daily.pack();
    const at = await daily.shop([]);
    const ids = await photos.sent(at, 2);
    const said = await saved(at, rice, { photo_upload_ids: ids }, { price: PRICED });
    // Photos alone, none ready yet: nothing said.
    expect(await beside(at, rice)).toBeNull();
    await photos.copies();
    const copies = [await photos.copyOf(ids[0] ?? ""), await photos.copyOf(ids[1] ?? "")];
    expect(copies).toEqual([
      expect.objectContaining({ width: 1200, height: 900 }),
      expect.objectContaining({ width: 1200, height: 900 }),
    ]);
    expect(await beside(at, rice)).toEqual({ id: said["id"], photos: copies });
    const search = await call(kit, "POST", "/v1/listed-product-searches", undefined, {
      payload: { what: { type: "entry", entry_id: rice }, zone_ids: [at.zoneId], quantity: 1 },
    });
    expect(search.statusCode).toBe(200);
    const [listed] = items(search);
    expect((listed?.["price"] as Json)["details"]).toEqual({ id: said["id"], photos: copies });
    for (const id of ids) expect(search.body).not.toContain(id);
    // The catalog's own card doesn't change (T71).
    expect(JSON.stringify(listed?.["variant"])).not.toContain("/branch/");
    // With its words; the one of two whose copy is ready.
    const [late] = (await photos.sent(at)) as [string];
    await saved(at, rice, { note: NOTE, photo_upload_ids: [late, ids[1]] });
    expect(await beside(at, rice)).toEqual({ id: expect.any(String) as unknown, note: NOTE, photos: [copies[1]] });
  });

  it("no more once replaced, taken away, or the product taken out of the shop: their public files go", async () => {
    const { at, rice, ids } = await selling(2, { note: NOTE });
    const [first, second] = ids as [string, string];
    expect([await photos.filesOf(first), await photos.filesOf(second)]).toEqual([2, 2]);
    await saved(at, rice, { note: NOTE, photo_upload_ids: [second] });
    expect((await beside(at, rice))?.["photos"]).toEqual([await photos.copyOf(second)]);
    await photos.copies();
    expect([await photos.filesOf(first), await photos.filesOf(second)]).toEqual([0, 2]);
    // The photo itself stays on record, as a voice's recording does.
    expect(kit.storage.objects.has(`monbro-private/checked/${first}`)).toBe(true);
    made(await daily.change(at, rice, "remove"));
    await photos.copies();
    expect(await photos.filesOf(second)).toBe(0);
    const [other] = (await photos.sent(at)) as [string];
    await saved(at, rice, { photo_upload_ids: [other] }, { expected_version: 0 });
    await photos.copies();
    await saved(at, rice, { photo_upload_ids: [] });
    await photos.copies();
    expect(await photos.filesOf(other)).toBe(0);
  });

  it("no more while its shop is suspended, and again when it no longer is", async () => {
    const { at, rice, ids } = await selling(1);
    const [id] = ids as [string];
    // At the branch, then at the whole merchant (S14).
    for (const [scope, scopeId] of [
      ["branch", at.branchId],
      ["merchant", at.merchantId],
    ] as const) {
      const all = async (on: boolean) => {
        for (const key of ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"])
          await counter.switched(key, scope, scopeId, on);
      };
      await all(false);
      expect(await beside(at, rice), scope).toBeUndefined();
      await photos.copies();
      expect(await photos.filesOf(id), scope).toBe(0);
      await all(true);
      await photos.copies();
      expect((await beside(at, rice))?.["photos"], scope).toEqual([await photos.copyOf(id)]);
    }
  });

  it("only once Studio has published the shop, and then without waiting for the hourly look", async () => {
    const { at, rice } = await selling(0);
    await verify(kit, at.merchantId, "submitted");
    const [id] = (await photos.sent(at)) as [string];
    await saved(at, rice, { photo_upload_ids: [id] });
    const waiting = () => kit.sql<{ kind: string }[]>`
      SELECT kind FROM app.job WHERE subject_id = ${id} AND state = 'queued' AND kind LIKE 'branch_photo.%'`;
    // Asked for shown or not: a decision committed as the save was couldn't have seen the photo.
    expect([...(await waiting())]).toEqual([{ kind: "branch_photo.derive" }]);
    await photos.copies();
    expect([await photos.copyOf(id), [...(await waiting())]]).toEqual([null, []]);
    const studio = await operator(kit, "admin");
    const [dossier] = await kit.sql<{ id: string; version: number }[]>`
      SELECT id, version FROM app.verification WHERE merchant_id = ${at.merchantId}`;
    made(
      await call(kit, "POST", `/v1/studio/verifications/${dossier?.id ?? ""}/decisions`, studio.access, {
        payload: { decision: "approve", permitted_activities: ["confirm_daily_prices"], owner_name: "Awa Ouédraogo" },
        headers: { ...keyed(randomUUID()), "if-match": `"${String(dossier?.version ?? 0)}"` },
      }),
    );
    await photos.copies();
    expect(await photos.filesOf(id)).toBe(2);
  });

  it("never stay public when taken away while their copy is being made", async () => {
    const { at, rice } = await selling(0);
    const [id] = (await photos.sent(at)) as [string];
    await saved(at, rice, { photo_upload_ids: [id] });
    // Its copy is still to make: nothing of it is public, and it may be the moment after.
    await saved(at, rice, { photo_upload_ids: [] });
    const queued = await kit.sql<{ kind: string }[]>`
      SELECT kind FROM app.job
      WHERE state = 'queued' AND subject_id = ${id} AND kind LIKE 'branch_photo.%' ORDER BY kind`;
    expect(queued.map((job) => job.kind)).toEqual(["branch_photo.derive", "branch_photo.withdraw"]);
    await photos.copies();
    expect(await photos.filesOf(id)).toBe(0);
  });

  it("follow the registration a merge keeps, and go with the one it ends", async () => {
    const [duplicate, target] = [await daily.pack(), await daily.pack()];
    const at = await daily.shop([]);
    const both = await daily.shop([]);
    const [moves] = (await photos.sent(at)) as [string];
    const [ends] = (await photos.sent(both)) as [string];
    const [stays] = (await photos.sent(both)) as [string];
    await saved(at, duplicate, { photo_upload_ids: [moves] });
    await saved(both, duplicate, { photo_upload_ids: [ends] });
    await saved(both, target, { photo_upload_ids: [stays] });
    await photos.copies();
    await daily.merged(duplicate, target);
    await photos.copies();
    expect([await photos.filesOf(moves), await photos.filesOf(ends), await photos.filesOf(stays)]).toEqual([2, 0, 2]);
    const again = { ...at, owner: await counter.again(at.owner) };
    expect(idsIn((await line(again, target))["details"])).toEqual([moves]);
  });

  it("are looked after by the worker's hourly look too: one with no copy, and one no longer shown", async () => {
    const { at, rice, ids } = await selling(1);
    const [id] = ids as [string];
    const [lost] = (await photos.sent(at)) as [string];
    await saved(at, rice, { photo_upload_ids: [lost] });
    // Both jobs lost.
    await kit.sql`UPDATE app.job SET state = 'done', lease_until = NULL WHERE state IN ('queued', 'running')`;
    await ensureBranchPhotoCopies(photos.deps);
    const queued = await kit.sql<{ kind: string; subject_id: string }[]>`
      SELECT kind, subject_id FROM app.job WHERE state = 'queued' AND subject_id = ANY(${[id, lost]}) ORDER BY kind`;
    expect([...queued]).toEqual([
      { kind: "branch_photo.derive", subject_id: lost },
      { kind: "branch_photo.withdraw", subject_id: id },
    ]);
  });
});

describe("an offer has photos of its own item (B09, M06; T71)", () => {
  it("shows none of these, and takes no details that are photos alone", async () => {
    const zone = await counter.area();
    const at = { ...(await counter.seller(zone.id, 3)), zoneId: zone.id };
    const screen = idOf(counter.hisense);
    const [id] = (await photos.sent(at)) as [string];
    await saved(at, screen, { photo_upload_ids: [id] });
    await photos.copies();
    const awa = await counter.shopper([zone.id]);
    const alone = await counter.offered(await counter.published(awa), at);
    const said = await saved(at, screen, { note: NOTE });
    const intent = await counter.published(awa);
    const offer = await counter.offered(intent, at);
    for (const [each, details] of [
      [alone, undefined],
      [offer, { id: said["id"], note: NOTE }],
    ] as const) {
      const read = await call(kit, "GET", `/v1/offers/${idOf(each)}`, awa.access);
      expect(read.json<Json>()["details"]).toEqual(details);
      expect(read.json<Json>()["photos"]).toEqual([]);
      expect(read.body).not.toContain(id);
    }
  });
});

describe("Studio reads a report of them and decides (S04; spec §19)", () => {
  let admin: { access: string; id: string };
  beforeEach(async () => {
    admin = await operator(kit, "admin");
  });
  const reported = async (detailsId: unknown) =>
    idOf(
      made(
        await call(kit, "POST", `/v1/product-details/${String(detailsId)}/reports`, (await buyer(kit)).access, {
          payload: { reason: "contact_details", note: "Un numéro sur la photo" },
          headers: keyed(randomUUID()),
        }),
      ),
    );
  const reading = (reportId: string) => call(kit, "GET", `/v1/studio/details-reports/${reportId}`, admin.access);
  const deciding = (reportId: string, outcome: "kept" | "hidden", key: string = randomUUID()) =>
    call(kit, "POST", `/v1/studio/details-reports/${reportId}/decision`, admin.access, {
      payload: { outcome, reason: "Un numéro de téléphone y est donné" },
      headers: keyed(key),
    });
  const signed = (id: string) => ({
    id,
    url: expect.stringContaining(`checked/${id}?token=`) as unknown,
    small_url: expect.stringContaining(`small/${id}?token=`) as unknown,
    url_expires_at: expect.any(String) as unknown,
  });

  it("as they were when reported, signed for the operator", async () => {
    const { at, rice, ids, details } = await selling(2);
    const report = await reported(details["id"]);
    const whole = ids.map(signed);
    const answer = (await reading(report)).json<Json>();
    expect(answer).toMatchObject({ id: report, state: "open", shown: true, hidden: false, photos: whole });
    expect([answer["shop_note"], answer["voice"]]).toEqual([undefined, undefined]);
    const list = await call(kit, "GET", "/v1/studio/details-reports?state=open&limit=100", admin.access);
    expect(items(list).find((item) => item["id"] === report)).toMatchObject({ photos: whole });
    await saved(at, rice, { photo_upload_ids: [ids[1]] });
    expect((await reading(report)).json()).toMatchObject({ shown: false, photos: whole });
  });

  it("hidden: gone for buyers with their public files, with every other set of the product's that has one of them", async () => {
    const { at, rice, ids, details } = await selling(2);
    const [first, second] = ids as [string, string];
    const report = await reported(details["id"]);
    const [third] = (await photos.sent(at)) as [string];
    const since = await saved(at, rice, { note: "Neuf", photo_upload_ids: [third, second] });
    await photos.copies();
    expect(await photos.filesOf(third)).toBe(2);
    const key = randomUUID();
    const answer = made(await deciding(report, "hidden", key));
    expect(answer).toMatchObject({ hidden: true, photos: [signed(first), signed(second)] });
    // The same decision again, its addresses signed afresh; the receipt never keeps one.
    expect(made(await deciding(report, "hidden", key))).toMatchObject({ photos: [signed(first), signed(second)] });
    const [receipt] = await kit.sql<{ answer: string }[]>`
      SELECT answer FROM app.idempotency_record
      WHERE operation_id = 'decideStudioDetailsReport' AND idempotency_key = ${key}`;
    expect(receipt?.answer).not.toContain("https:");
    expect(await beside(at, rice)).toBeNull();
    await photos.copies();
    expect([await photos.filesOf(first), await photos.filesOf(second), await photos.filesOf(third)]).toEqual([0, 0, 0]);
    // The shop still sees what was taken off, and that it was.
    const now = (await line(at, rice))["details"] as Json;
    expect(now).toMatchObject({ id: since["id"], note: "Neuf", taken_off_at: instant() });
    expect(idsIn(now)).toEqual([third, second]);
    // Sent back as they are, their photos said or not, they stay taken off; one of them can't come back.
    for (const same of [{ note: "Neuf" }, { note: "Neuf", photo_upload_ids: [third, second] }])
      expect(await saved(at, rice, same)).toMatchObject({ id: since["id"], taken_off_at: now["taken_off_at"] });
    expect(codeOf(await saving(at, rice, { note: "Neuf", photo_upload_ids: [third] }))).toEqual([
      404,
      "NOT_FOUND",
      `${AT}.0`,
    ]);
    // Any other change starts without them.
    const next = await saved(at, rice, { note: "Dans son carton" });
    expect(next).toEqual({ id: expect.any(String) as unknown, note: "Dans son carton", saved_at: instant() });
    const [fresh] = (await photos.sent(at)) as [string];
    expect(idsIn(await saved(at, rice, { photo_upload_ids: [fresh] }))).toEqual([fresh]);
    await photos.copies();
    expect((await beside(at, rice))?.["photos"]).toEqual([await photos.copyOf(fresh)]);
  });

  it("kept: they stay, and so do their public files", async () => {
    const { at, rice, ids, details } = await selling(1);
    made(await deciding(await reported(details["id"]), "kept"));
    await photos.copies();
    expect((await beside(at, rice))?.["photos"]).toEqual([await photos.copyOf(ids[0] ?? "")]);
  });

  it("waits for a save under way, and takes off what it saved", async () => {
    const { at, rice, ids, details } = await selling(1);
    const report = await reported(details["id"]);
    const version = await versionAt(at, rice);
    const [first, second] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.branch_product WHERE branch_id = ${at.branchId} AND variant_id = ${rice} FOR UPDATE`,
      () => saving(at, rice, { note: "Neuf", photo_upload_ids: ids }, { more: { expected_version: version } }),
      () => deciding(report, "hidden"),
    );
    made(first);
    expect(made(second)).toMatchObject({ hidden: true });
    expect((await kept(at, rice)).map((row) => row.hidden)).toEqual([true, true]);
    await photos.copies();
    expect(await photos.filesOf(ids[0] ?? "")).toBe(0);
  });
});
