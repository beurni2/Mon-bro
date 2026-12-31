// A shop's own details on a product, written or recorded (ADR-092; M07, B09, B11, S04; T1, T2, T6 to T9, T14, T24, T27,
// T46, T54, T72; docs/plans/stage-6-shop-details.md, "Tests first"): the recording on its way; each save and each
// refusal; buyers reading them beside a price that counts and on an offer as it was sent; who may hear one, at each
// moment that matters; reports, and Studio's decision with all it hides; and two saves at once.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FEE,
  Counter,
  idOf,
  items,
  keyed,
  made,
  PRICE,
  type Person,
  type Seller,
  type Who,
} from "../counter/counter.ts";
import { buyer, call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices, HOUR_MS } from "../pro/daily-prices.ts";
import { addBranch, staff } from "../pro/shops.ts";
import { Recorder } from "./recordings.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);
const recorder = new Recorder(kit);
const NOTE = "Livré avec sa télécommande et ses deux piles.";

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

const nowMs = () => Number(kit.clock.peek().epochMicroseconds / 1000n);
const instant = (ms = 0) => new Date(nowMs() + ms).toISOString();
const codeOf = (answer: LightMyRequestResponse) => {
  const body = answer.json<Json>();
  return [answer.statusCode, body["code"], ...(body["param"] === undefined ? [] : [body["param"]])];
};
const again = async <At extends Seller>(at: At): Promise<At> => ({ ...at, owner: await counter.again(at.owner) });

/** The page's line of the product, new unless said (M07). */
async function line(at: Seller, variantId: string, who: Who = at.owner, condition = "new"): Promise<Json> {
  const answer = await call(kit, "GET", `/v1/branches/${at.branchId}/products/${variantId}`, who.access);
  if (answer.statusCode !== 200) throw new Error(`shop-details: the page answered ${answer.body}`);
  const found = (answer.json<Json>()["lines"] as Json[]).find((each) => each["condition"] === condition);
  if (found === undefined) throw new Error("shop-details: no such line");
  return found;
}
const versionAt = async (at: Seller, variantId: string, condition = "new") =>
  ((await line(at, variantId, at.owner, condition))["registration"] as Json | undefined)?.["version"] ?? 0;

/** What the save answers, from the product's version now. */
async function saving(
  at: Seller,
  variantId: string,
  body: Json,
  { who = at.owner, key = randomUUID() }: { who?: { access: string }; key?: string } = {},
): Promise<LightMyRequestResponse> {
  const { condition = "new", expected_version = await versionAt(at, variantId, condition as string) } = body;
  return call(kit, "POST", `/v1/branches/${at.branchId}/product-saves`, who.access, {
    payload: { ...body, variant_id: variantId, condition, expected_version },
    headers: keyed(key),
  });
}
const saved = async (at: Seller, variantId: string, details: Json, more: Json = {}): Promise<Json> =>
  made(await saving(at, variantId, { details, ...more }))["details"] as Json;

/** What anyone reads beside the shop's price in the comparison: undefined without a price there, null without details. */
async function beside(at: Seller & { zoneId: string }, variantId: string): Promise<Json | null | undefined> {
  const answer = await call(kit, "GET", `/v1/daily-prices/${variantId}?zone_id=${at.zoneId}`, undefined);
  const [price] = answer.json<Json>()["prices"] as Json[];
  return price === undefined ? undefined : ((price["details"] ?? null) as Json | null);
}

/** A shop with a price of the day on a fresh product, and these details. */
async function selling(details: Json = { note: NOTE }) {
  const rice = await daily.pack();
  const at = await daily.shop([]);
  const answer = made(
    await saving(at, rice, { price: { amount_xof: 15_000, expected_version: 0 }, details, expected_version: 0 }),
  );
  return { at, rice, details: answer["details"] as Json };
}

const hearing = (detailsId: string, who?: Who) =>
  call(kit, "GET", `/v1/product-details/${detailsId}/recording`, who?.access);
const reporting = (
  detailsId: string,
  who: Who,
  body: Json = { reason: "contact_details", note: "Son numéro est dedans" },
  key: string | null = randomUUID(),
) => call(kit, "POST", `/v1/product-details/${detailsId}/reports`, who?.access, { payload: body, headers: keyed(key) });

/** All the details the product had at the branch, the oldest first. */
const kept = (at: Seller, variantId: string) =>
  kit.sql<{ id: string; note: string | null; upload_id: string | null; ended: boolean; hidden: boolean }[]>`
    SELECT d.id, d.note, d.upload_id, d.ended_at IS NOT NULL AS ended, d.hidden_at IS NOT NULL AS hidden
    FROM app.product_details d JOIN app.branch_product p ON p.id = d.registration_id
    WHERE p.branch_id = ${at.branchId} AND p.variant_id = ${variantId} ORDER BY d.saved_at, d.id`;

// ---- An offer.

const revising = (at: Seller, offer: Json, intent: Json, more: Json = {}) =>
  call(kit, "POST", `/v1/branches/${at.branchId}/offers/${idOf(offer)}/revisions`, at.owner.access, {
    payload: {
      intent_revision: intent["revision"],
      quantity: 1,
      unit_price_xof: PRICE,
      fees: [FEE],
      valid_until: intent["expires_at"],
      warranty_months: 12,
      ...more,
    },
    headers: { ...keyed(randomUUID()), "if-match": `"${String(offer["version"])}"` },
  });
const buyerReads = (offer: Json, who: Who) => call(kit, "GET", `/v1/offers/${idOf(offer)}`, who?.access);
const branchReads = (at: Seller, offer: Json, who: Who = at.owner) =>
  call(kit, "GET", `/v1/branches/${at.branchId}/offers/${idOf(offer)}`, who.access);

/** A shop whose screen has these details, and its offer of it on a fresh buyer's request. */
async function offering(details: Json = { note: NOTE }) {
  const zone = await counter.area();
  const at = { ...(await counter.seller(zone.id, 3)), zoneId: zone.id };
  const screen = idOf(counter.hisense);
  const said = await saved(at, screen, details);
  const awa = await counter.shopper([zone.id]);
  const intent = await counter.published(awa);
  return { at, screen, said, awa, intent, offer: await counter.offered(intent, at) };
}

describe("a recording on its way (createShopRecording, getShopRecordingUpload)", () => {
  it("is ready once the worker kept its sound alone, with its length, and never an address", async () => {
    const at = await daily.shop([]);
    const file = recorder.file({ ms: 12_400 });
    const ticket = await recorder.ticket(at, at.owner, file.length);
    expect(ticket).toEqual({
      recording_id: expect.stringMatching(/^upl_/u) as unknown,
      upload_url: expect.stringMatching(/^https:/u) as unknown,
      headers: [
        { name: "Content-Type", value: "audio/mp4" },
        { name: "Cache-Control", value: "no-store" },
      ],
      expires_at: expect.any(String) as unknown,
      server_time: instant(),
    });
    const id = ticket["recording_id"] as string;
    const upload = async (who: Who = at.owner) => recorder.reading(at, id, who);
    expect((await upload()).json()).toEqual({ id, status: "pending", created_at: instant(), server_time: instant() });
    recorder.send(ticket, file);
    await recorder.work();
    expect((await upload()).json()).toEqual({
      id,
      status: "ready",
      seconds: 12,
      created_at: instant(),
      ready_at: instant(),
      server_time: instant(),
    });
    const copy = kit.storage.objects.get(`monbro-private/checked/${id}`);
    expect(copy?.contentType).toBe("audio/mp4");
    expect(Buffer.from(copy?.bytes ?? []).equals(Buffer.from(file))).toBe(false);
    expect(kit.storage.objects.has(`monbro-private/pending/${id}`)).toBe(false);
  });

  it("says why one is refused: another file, another size, too short or too long", async () => {
    const at = await daily.shop([]);
    const cases: [Uint8Array, number | undefined, string][] = [
      [recorder.file({ ms: 900 }), undefined, "length"],
      [recorder.file({ ms: 31_500 }), undefined, "length"],
      [recorder.file({ handler: "vide" }), undefined, "type"],
      [new TextEncoder().encode("ceci n'est pas un enregistrement, mais du texte"), undefined, "type"],
      [recorder.file({ ms: 3_000 }), 20, "size"],
    ];
    for (const [file, declared, rejection] of cases) {
      const ticket = await recorder.ticket(at, at.owner, declared ?? file.length);
      recorder.send(ticket, file);
      await recorder.work();
      const answer = (await recorder.reading(at, ticket["recording_id"] as string, at.owner)).json<Json>();
      expect([answer["status"], answer["rejection"], answer["seconds"]], rejection).toEqual([
        "rejected",
        rejection,
        undefined,
      ]);
    }
  });

  it("counts whole seconds from 1 to 30, whatever the recorder took to stop", async () => {
    const at = await daily.shop([]);
    for (const [ms, seconds] of [
      [1_050, 1],
      [30_900, 30],
    ] as const) {
      const id = await recorder.recorded(at, at.owner, { ms });
      expect((await recorder.reading(at, id, at.owner)).json<Json>()["seconds"]).toBe(seconds);
    }
  });

  it("is its sender's alone, at that branch, and only a recording", async () => {
    const at = await daily.shop([]);
    const id = await recorder.recorded(at);
    const other = await daily.shop([]);
    const elsewhere = { ...at, branchId: await addBranch(kit, at, at.zoneId, "Deuxième adresse") };
    const missing = codeOf(await recorder.reading(at, "upl_nowhere", at.owner));
    expect(missing).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await recorder.reading(at, id, await counter.clerk(at)))).toEqual(missing);
    expect(codeOf(await recorder.reading(at, id, await counter.cashier(at)))).toEqual(missing);
    expect(codeOf(await recorder.reading(other, id, other.owner))).toEqual(missing);
    expect(codeOf(await recorder.reading(elsewhere, id, at.owner))).toEqual(missing);
    expect(codeOf(await recorder.reading(at, id, await buyer(kit)))).toEqual(missing);
    // Nor is it one of the shop's photos.
    expect(codeOf(await call(kit, "GET", `/v1/uploads/${id}`, at.owner.access))).toEqual(missing);
    expect(codeOf(await call(kit, "GET", `/v1/me/uploads/${id}`, at.owner.access))).toEqual(missing);
  });

  it("is asked for by whoever lists a product there, and a replay signs a new address until the file arrives", async () => {
    const at = await daily.shop([]);
    expect(codeOf(await recorder.asking(at, await counter.cashier(at)))).toEqual([403, "FORBIDDEN"]);
    expect(codeOf(await recorder.asking(at, await buyer(kit)))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await recorder.asking(at, at.owner, 2_000, null))).toEqual([
      422,
      "INVALID_REQUEST",
      "Idempotency-Key",
    ]);
    const key = randomUUID();
    const file = recorder.file();
    const first = made(await recorder.asking(at, at.owner, file.length, key));
    const second = made(await recorder.asking(at, at.owner, file.length, key));
    expect(second["recording_id"]).toBe(first["recording_id"]);
    recorder.send(second, file);
    await recorder.work();
    expect(codeOf(await recorder.asking(at, at.owner, file.length, key))).toEqual([409, "STATE_CONFLICT"]);
  });
});

describe("a shop says something of a product (saveBranchProduct `details`; M07)", () => {
  it("keeps a note, a recording or both, each change with an id of its own", async () => {
    const at = await daily.shop([]);
    const rice = await daily.pack();
    expect((await line(at, rice))["details"]).toBeUndefined();

    const note = await saved(at, rice, { note: NOTE });
    expect(note).toEqual({ id: expect.stringMatching(/^pdt_/u) as unknown, note: NOTE, saved_at: instant() });
    expect((await line(at, rice))["details"]).toEqual(note);

    const recordingId = await recorder.recorded(at, at.owner, { ms: 8_000 });
    const both = await saved(at, rice, { note: NOTE, recording_id: recordingId });
    const voice = { recording_id: recordingId, seconds: 8 };
    expect(both).toEqual({ id: expect.any(String) as unknown, note: NOTE, voice, saved_at: instant() });
    expect(both["id"]).not.toBe(note["id"]);

    // Every member of its staff reads them; and one who lists products may keep the recording another made.
    expect((await line(at, rice, await counter.cashier(at)))["details"]).toEqual(both);
    const clerk = await counter.clerk(at);
    const alone = made(await saving(at, rice, { details: { recording_id: recordingId } }, { who: clerk }))["details"];
    expect(alone).toEqual({ id: expect.any(String) as unknown, voice, saved_at: instant() });

    expect((await kept(at, rice)).map((row) => [row.note, row.upload_id, row.ended])).toEqual(
      expect.arrayContaining([
        [NOTE, null, true],
        [NOTE, recordingId, true],
        [null, recordingId, false],
      ]),
    );
    // With neither, it has none.
    expect(await saved(at, rice, {})).toBeUndefined();
    expect((await line(at, rice))["details"]).toBeUndefined();
    expect((await kept(at, rice)).every((row) => row.ended)).toBe(true);
  });

  it("changes nothing when they're the same, or not sent", async () => {
    const at = await daily.shop([]);
    const rice = await daily.pack();
    const recordingId = await recorder.recorded(at);
    const first = await saved(at, rice, { note: NOTE, recording_id: recordingId });
    kit.clock.advance(60_000);
    expect(await saved(at, rice, { note: NOTE, recording_id: recordingId })).toEqual(first);
    const more = made(await saving(at, rice, { availability: "unavailable" }));
    expect([more["details"], (more["product"] as Json)["availability"]]).toEqual([first, "unavailable"]);
    expect(await kept(at, rice)).toHaveLength(1);
  });

  it("keeps the note as others will read it, and refuses one with nothing to read, a link or an address", async () => {
    const at = await daily.shop([]);
    const rice = await daily.pack();
    const written = "Neuf, sous garantie.\r\n\r\n\r\n\u202EAppelez le 70 12 34 56\u200B.";
    expect((await saved(at, rice, { note: written }))["note"]).toBe("Neuf, sous garantie.\n\nAppelez le 70 12 34 56.");
    const before = await kept(at, rice);
    for (const note of [
      "\u200B\u2800\u3164",
      "Voir https://exemple.bf/promo",
      "Sur www.exemple.com",
      "Écris à boutique@exemple.bf",
      "wa.me/22670123456",
    ]) {
      expect(codeOf(await saving(at, rice, { details: { note } })), note).toEqual([
        422,
        "INVALID_REQUEST",
        "details.note",
      ]);
    }
    expect(codeOf(await saving(at, rice, { details: { note: "a".repeat(301) } }))[0]).toBe(422);
    expect(await kept(at, rice)).toEqual(before);
  });

  it("takes only a ready recording of the caller's for that branch, never saved before", async () => {
    const at = await daily.shop([]);
    const rice = await daily.pack();
    const other = await daily.shop([]);
    const elsewhere = { ...at, branchId: await addBranch(kit, at, at.zoneId, "Deuxième adresse") };
    const file = recorder.file();
    const waiting = (await recorder.ticket(at, at.owner, file.length))["recording_id"] as string;
    const refused = await recorder.recorded(at, at.owner, { ms: 500 });
    const usedOnce = await recorder.recorded(at);
    const second = await daily.pack();
    await saved(at, second, { recording_id: usedOnce });
    await saved(at, second, {});
    const cases: [string, unknown[]][] = [
      [waiting, [409, "MEDIA_NOT_READY", "details.recording_id"]],
      [refused, [409, "MEDIA_NOT_READY", "details.recording_id"]],
      ["upl_nowhere", [404, "NOT_FOUND", "details.recording_id"]],
      [usedOnce, [404, "NOT_FOUND", "details.recording_id"]],
      [await recorder.recorded(other), [404, "NOT_FOUND", "details.recording_id"]],
      [await recorder.recorded(elsewhere), [404, "NOT_FOUND", "details.recording_id"]],
      [await recorder.recorded(at, await counter.clerk(at)), [404, "NOT_FOUND", "details.recording_id"]],
    ];
    for (const [recordingId, answer] of cases) {
      const price = { amount_xof: 9_000, expected_version: 0 };
      const said = await saving(at, rice, { details: { note: NOTE, recording_id: recordingId }, price });
      expect(codeOf(said), recordingId).toEqual(answer);
    }
    // Nothing of any of those saves was kept: neither the product, nor its price, nor its note.
    expect(await line(at, rice)).toEqual({ condition: "new", price: { version: 0, current: false } });
    // The same key again, once the recording is ready.
    const key = randomUUID();
    const body = { details: { recording_id: waiting }, expected_version: 0 };
    expect(codeOf(await saving(at, rice, body, { key }))[1]).toBe("MEDIA_NOT_READY");
    recorder.sendTo(waiting, file);
    // The worker had looked already, and found nothing yet: its next turn comes within the minute.
    kit.clock.advance(60_000);
    await recorder.work();
    const first = await saving(at, rice, body, { key });
    expect(made(first)["details"]).toMatchObject({ voice: { recording_id: waiting, seconds: 3 } });
    expect((await saving(at, rice, body, { key })).body).toBe(first.body);
    expect(await kept(at, rice)).toHaveLength(1);
  });

  it("refuses the shop's own photos until the server keeps them (ADR-104), and saves nothing then", async () => {
    const { at, rice, details } = await selling();
    for (const photos of [["upl_a_photo_of_its_own"], []]) {
      const answer = await saving(at, rice, { details: { note: "Autre chose.", photo_upload_ids: photos } });
      expect(codeOf(answer)).toEqual([422, "INVALID_REQUEST", "details.photo_upload_ids"]);
    }
    expect(await kept(at, rice)).toMatchObject([{ id: details["id"], note: NOTE, ended: false }]);
  });

  it("gives them to the version read, so the second of two pages open at once is told to read again", async () => {
    const at = await daily.shop([]);
    const rice = await daily.pack();
    await saved(at, rice, { note: NOTE });
    const version = (await versionAt(at, rice)) as number;
    const [first, second] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.branch_product WHERE branch_id = ${at.branchId} AND variant_id = ${rice} FOR UPDATE`,
      () => saving(at, rice, { details: { note: "Le premier" }, expected_version: version }),
      () => saving(at, rice, { details: { note: "Le second" }, expected_version: version }),
    );
    expect(made(first)["details"]).toMatchObject({ note: "Le premier" });
    expect(codeOf(second)).toEqual([409, "VERSION_CONFLICT", "expected_version"]);
    expect((await line(at, rice))["details"]).toMatchObject({ note: "Le premier" });
  });

  it("loses them with the product taken out of the shop, and starts again with none", async () => {
    const at = await daily.shop([]);
    const rice = await daily.pack();
    await saved(at, rice, { note: NOTE });
    made(await daily.change(at, rice, "remove"));
    expect(await line(at, rice)).not.toHaveProperty("details");
    expect((await kept(at, rice)).map((row) => row.ended)).toEqual([true]);
    made(await saving(at, rice, { expected_version: 0 }));
    expect(await line(at, rice)).not.toHaveProperty("details");
  });
});

describe("buyers read them beside a price of the day (compareDailyPrices; B11)", () => {
  it("until the price ends or the shop changes them, and never the recording's own id", async () => {
    const { at, rice } = await selling();
    const recordingId = await recorder.recorded(at, at.owner, { ms: 5_000 });
    const both = await saved(at, rice, { note: NOTE, recording_id: recordingId });
    expect(await beside(at, rice)).toEqual({ id: both["id"], note: NOTE, voice: { seconds: 5 } });
    const list = await call(kit, "GET", `/v1/daily-prices?zone_id=${at.zoneId}`, undefined);
    expect(list.body).not.toContain(NOTE);
    await saved(at, rice, {});
    expect(await beside(at, rice)).toBeNull();
    await saved(at, rice, { note: "Autre chose" });
    kit.clock.advance(24 * HOUR_MS - 1);
    expect(await beside(at, rice)).toMatchObject({ note: "Autre chose" });
    kit.clock.advance(1);
    expect(await beside(at, rice)).toBeUndefined();
  });
});

describe("an offer keeps those it was sent with (B09, M06; T72)", () => {
  it("whatever the shop says after, until it revises the offer", async () => {
    const recordings = await offering();
    const { at, screen, awa, intent, offer, said } = recordings;
    const sent = { id: said["id"], note: NOTE };
    expect(offer["details"]).toEqual(sent);
    await saved(at, screen, { note: "Autre chose" });
    expect((await buyerReads(offer, awa)).json<Json>()["details"]).toEqual(sent);
    expect((await branchReads(at, offer)).json<Json>()["details"]).toEqual(sent);
    const list = await call(kit, "GET", `/v1/intents/${idOf(intent)}/matches`, awa.access);
    expect(items(list)[0]?.["details"]).toEqual(sent);

    const revised = made(await revising(at, offer, intent));
    expect(revised["details"]).toMatchObject({ note: "Autre chose" });
    expect((revised["previous"] as Json)["details"]).toBeUndefined();
    await saved(at, screen, {});
    const third = made(await revising(at, revised, intent));
    expect(third["details"]).toBeUndefined();
  });
});

describe("who hears a recording (getShopRecording; T7, T14)", () => {
  const NOWHERE = [404, "NOT_FOUND"];
  const heard = async (detailsId: string, who?: Who) => (await hearing(detailsId, who)).statusCode;

  it("anyone, to the last second of the price it stands beside, by an address of ten minutes", async () => {
    const at = await daily.shop([]);
    const rice = await daily.pack();
    const recordingId = await recorder.recorded(at, at.owner, { ms: 5_000 });
    const said = await saved(at, rice, { recording_id: recordingId });
    const id = said["id"] as string;
    // No price yet: its staff hear it, nobody else.
    expect(await heard(id)).toBe(404);
    expect(await heard(id, await buyer(kit))).toBe(404);
    expect(await heard(id, await counter.cashier(at))).toBe(200);
    made(await saving(at, rice, { price: { amount_xof: 5_000, expected_version: 0 } }));
    const answer = await hearing(id);
    expect(answer.json()).toEqual({
      url: expect.stringContaining(`checked/${recordingId}`) as unknown,
      url_expires_at: instant(570_000),
      seconds: 5,
      server_time: instant(),
    });
    expect(answer.headers["cache-control"]).toBe("private, no-store");
    kit.clock.advance(24 * HOUR_MS - 1);
    expect(await heard(id)).toBe(200);
    kit.clock.advance(1);
    expect(codeOf(await hearing(id))).toEqual(NOWHERE);
  });

  it("nobody, for details without one, ones nobody made, and none once the shop is suspended", async () => {
    const { at, rice, details } = await selling();
    expect(codeOf(await hearing(details["id"] as string))).toEqual(NOWHERE);
    expect(codeOf(await hearing("pdt_nowhere"))).toEqual(NOWHERE);
    const said = await saved(at, rice, { recording_id: await recorder.recorded(at) });
    expect(await heard(said["id"] as string)).toBe(200);
    await kit.sql`UPDATE app.verification SET status = 'restricted', permitted_activities = '{answer_requests}'
                  WHERE merchant_id = ${at.merchantId}`;
    expect(codeOf(await hearing(said["id"] as string))).toEqual(NOWHERE);
  });

  it("anyone, exactly while the comparison shows them: not paused, switched off, in a closed zone, nor after a merge", async () => {
    const zone = await counter.area();
    const [rice, target] = [await daily.pack(), await daily.pack()];
    const at = await daily.shop([rice], zone.id);
    const recordingId = await recorder.recorded(at);
    const price = { amount_xof: 5_000, expected_version: 0 };
    const id = (await saved(at, rice, { recording_id: recordingId }, { price }))["id"] as string;
    const both = async (variantId = rice) => {
      const shown = ((await beside({ ...at, zoneId: zone.id }, variantId))?.["id"] ?? null) === id;
      expect(await heard(id)).toBe(shown ? 200 : 404);
      return shown;
    };
    expect(await both()).toBe(true);
    const registration = (await line(at, rice))["registration"] as Json;
    const change = async (action: "pause" | "resume", version: number) =>
      made(
        await call(kit, "POST", `/v1/branches/${at.branchId}/product-changes`, at.owner.access, {
          payload: {
            changes: [{ action, registration_id: idOf(registration), expected_version: version }],
            confirmed: true,
          },
          headers: keyed(randomUUID()),
        }),
      );
    const version = registration["version"] as number;
    await change("pause", version);
    expect(await both()).toBe(false);
    await change("resume", version + 1);
    expect(await both()).toBe(true);
    const features = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"] as const;
    for (const key of features) await counter.switched(key, "branch", at.branchId, false);
    expect(await both()).toBe(false);
    for (const key of features) await counter.switched(key, "branch", at.branchId, true);
    await kit.sql`UPDATE app.zone SET active = false WHERE id = ${zone.id}`;
    expect(await both()).toBe(false);
    await kit.sql`UPDATE app.zone SET active = true WHERE id = ${zone.id}`;
    expect(await both()).toBe(true);
    await daily.merged(rice, target);
    await both(target);
    expect(await heard(id, (await again(at)).owner)).toBe(200);
  });

  it("anyone, as the shop says the same price again", async () => {
    const { at, rice } = await selling();
    const id = (await saved(at, rice, { recording_id: await recorder.recorded(at) }))["id"] as string;
    // The read's own time, from just before the price it finds.
    const said = nowMs();
    kit.clock.set(new Date(said - 1));
    const before = kit.clock.peek();
    kit.clock.set(new Date(said));
    vi.spyOn(kit.clock, "sample").mockResolvedValueOnce(before);
    const answer = await hearing(id);
    expect([answer.statusCode, answer.json<Json>()["server_time"]]).toEqual([200, instant()]);
  });

  it("tells a session that ended to renew itself, rather than reading as a guest", async () => {
    const { at, rice } = await selling();
    const said = await saved(at, rice, { recording_id: await recorder.recorded(at) });
    const awa = await buyer(kit);
    expect(await heard(said["id"] as string, awa)).toBe(200);
    kit.clock.advance(16 * 60_000);
    expect(codeOf(await hearing(said["id"] as string, awa))).toEqual([401, "UNAUTHENTICATED"]);
    expect(codeOf(await hearing(said["id"] as string, { access: "n'importe quoi" }))).toEqual([401, "UNAUTHENTICATED"]);
    expect(await heard(said["id"] as string)).toBe(200);
  });

  it("an offer's buyer, for its current version, whatever became of it, and never above the budget (T8, T27)", async () => {
    const zone = await counter.area();
    const at = { ...(await counter.seller(zone.id, 3)), zoneId: zone.id };
    const screen = idOf(counter.hisense);
    const first = await saved(at, screen, { recording_id: await recorder.recorded(at) });
    const awa = await counter.shopper([zone.id]);
    const intent = await counter.published(awa);
    const offer = await counter.offered(intent, at);
    const second = await saved(at, screen, { recording_id: await recorder.recorded(at) });
    const [one, two] = [first["id"] as string, second["id"] as string];
    const stranger = await buyer(kit);
    const clerk = await counter.clerk(at);
    const cashier = await counter.cashier(at);
    // The offer has the first; the product, the second.
    expect([await heard(one, awa), await heard(two, awa)]).toEqual([200, 404]);
    expect([await heard(one, stranger), await heard(one)]).toEqual([404, 404]);
    // Its staff: those who read offers hear both; a cashier, what the product's page has.
    expect([await heard(one, clerk), await heard(two, clerk)]).toEqual([200, 200]);
    expect([await heard(one, cashier), await heard(two, cashier)]).toEqual([404, 200]);
    // Revised, the offer has the second; the first is on no version its buyer reads.
    const revised = made(await revising(at, offer, intent));
    expect([await heard(one, awa), await heard(two, awa), await heard(one, clerk)]).toEqual([404, 200, 404]);
    // Above the budget, the offer doesn't exist for its buyer, nor does its recording.
    const above = made(await revising(at, revised, intent, { unit_price_xof: 400_000 }));
    expect(codeOf(await hearing(two, awa))).toEqual(NOWHERE);
    expect((await buyerReads(above, awa)).statusCode).toBe(404);
    made(await revising(at, above, intent));
    expect(await heard(two, awa)).toBe(200);
    // The product taken out of the shop, the offer keeps what it was sent with.
    made(await daily.change(at, screen, "remove"));
    expect([await heard(two, awa), await heard(two, cashier)]).toEqual([200, 404]);
  });
});

describe("a report (reportShopDetails; S04)", () => {
  it("counts once for an account until Studio decides, and tells the shop nothing", async () => {
    const { at, details } = await selling();
    const id = details["id"] as string;
    const awa = await buyer(kit);
    const first = made(await reporting(id, awa));
    expect(first).toEqual({ id: expect.stringMatching(/^drp_/u) as unknown, received_at: instant() });
    kit.clock.advance(1_000);
    expect(made(await reporting(id, awa, { reason: "abusive" }))).toEqual(first);
    expect(idOf(made(await reporting(id, await buyer(kit))))).not.toBe(first["id"]);
    const [events] = await kit.sql<{ n: number; payloads: string }[]>`
      SELECT count(*)::int4 AS n, string_agg(payload::text, ' ') AS payloads FROM app.outbox_event
      WHERE event_type = 'product_details.reported' AND payload ->> 'details_id' = ${id}`;
    expect(events?.n).toBe(2);
    expect(events?.payloads).not.toContain(awa.id);
    expect(events?.payloads).not.toContain("numéro");
    expect(JSON.stringify(await line(at, await variantOf(id)))).not.toMatch(/report|drp_/u);
  });

  it("takes what the product had until a day ago, never what's older, unknown or the shop's own", async () => {
    const { at, rice, details } = await selling();
    const id = details["id"] as string;
    const manager = await counter.manager(at);
    const other = { ...at, branchId: await addBranch(kit, at, at.zoneId, "Deuxième adresse") };
    const elsewhere = await staff(kit, at.merchantId, other.branchId, "cashier");
    for (const who of [at.owner, manager, elsewhere]) {
      expect(codeOf(await reporting(id, who))).toEqual([403, "FORBIDDEN"]);
    }
    expect(codeOf(await reporting("pdt_nowhere", await buyer(kit)))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await reporting(id, undefined))).toEqual([401, "UNAUTHENTICATED"]);
    expect(codeOf(await reporting(id, await buyer(kit), { reason: "spam" }, null))).toEqual([
      422,
      "INVALID_REQUEST",
      "Idempotency-Key",
    ]);
    await saved(at, rice, {});
    kit.clock.advance(24 * HOUR_MS - 1);
    made(await reporting(id, await buyer(kit)));
    kit.clock.advance(1);
    expect(codeOf(await reporting(id, await buyer(kit)))).toEqual([404, "NOT_FOUND"]);
  });

  it("takes an offer's from its buyer, however old, and from no one else", async () => {
    const { at, screen, awa, offer, said } = await offering();
    await saved(at, screen, {});
    kit.clock.advance(25 * HOUR_MS);
    const mine = await counter.again(awa);
    expect((await buyerReads(offer, mine)).statusCode).toBe(200);
    expect(codeOf(await reporting(said["id"] as string, await buyer(kit)))).toEqual([404, "NOT_FOUND"]);
    made(await reporting(said["id"] as string, mine));
    // Its shop's cashier, who bought from it: theirs, whatever they read.
    await kit.sql`
      INSERT INTO app.staff_grant (id, merchant_id, branch_id, user_id, role, starts_at, created_at, updated_at)
      SELECT ${`grt_${randomUUID()}`}, ${at.merchantId}, ${at.branchId}, ${mine.id}, 'cashier', t, t, t
      FROM (VALUES ('2026-12-01T08:00:00Z'::timestamptz)) AS made (t)`;
    expect(codeOf(await reporting(said["id"] as string, mine))).toEqual([403, "FORBIDDEN"]);
  });

  it("answers a retry with the report it made, taken off since or not, and a key sent again elsewhere as the policy does", async () => {
    const [awa, admin, support] = [await buyer(kit), await operator(kit, "admin"), await operator(kit, "support")];
    const [theirs, others] = [await selling(), await selling()];
    const id = theirs.details["id"] as string;
    const key = randomUUID();
    const first = await reporting(id, awa, { reason: "spam" }, key);
    made(first);
    const queue = items(await call(kit, "GET", "/v1/studio/details-reports?limit=100", support.access));
    const report = queue.find((one) => one["id"] === first.json<Json>()["id"]);
    const hides = await call(
      kit,
      "POST",
      `/v1/studio/details-reports/${String(report?.["id"])}/decision`,
      admin.access,
      {
        payload: { outcome: "hidden", reason: "Un numéro y est dit." },
        headers: keyed(randomUUID()),
      },
    );
    expect(hides.statusCode, hides.body).toBe(201);
    expect((await reporting(id, awa, { reason: "spam" }, key)).body).toBe(first.body);
    expect(codeOf(await reporting(id, awa, { reason: "other" }, key))).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
    // Other details, under the same key: a mismatch only for ones they could report.
    expect(codeOf(await reporting("pdt_nowhere", awa, { reason: "spam" }, key))).toEqual([404, "NOT_FOUND"]);
    const elsewhere = await reporting(others.details["id"] as string, awa, { reason: "spam" }, key);
    expect(codeOf(elsewhere)).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
  });

  it("is limited to 20 in ten minutes, before anything is looked up, and never for a key answered", async () => {
    const awa = await buyer(kit);
    const { details } = await selling();
    const key = randomUUID();
    const first = await reporting(details["id"] as string, awa, { reason: "spam" }, key);
    made(first);
    for (let i = 0; i < 19; i += 1) {
      expect((await reporting("pdt_nowhere", awa)).statusCode).toBe(404);
    }
    const answer = await reporting("pdt_nowhere", awa);
    expect([answer.statusCode, answer.json<Json>()["code"]]).toEqual([429, "RATE_LIMITED"]);
    expect((await reporting(details["id"] as string, awa, { reason: "spam" }, key)).body).toBe(first.body);
  });
});

/** The product some details are on. */
async function variantOf(detailsId: string): Promise<string> {
  const [row] = await kit.sql<{ variant_id: string }[]>`
    SELECT p.variant_id FROM app.product_details d JOIN app.branch_product p ON p.id = d.registration_id
    WHERE d.id = ${detailsId}`;
  if (row === undefined) throw new Error("shop-details: no such details");
  return row.variant_id;
}

describe("Studio reads a report, hears it and decides (S04; spec §19)", () => {
  let admin: { access: string; id: string };
  let support: { access: string; id: string };
  beforeEach(async () => {
    admin = await operator(kit, "admin");
    support = await operator(kit, "support");
  });
  const reportsOf = async (query = "limit=100") =>
    items(await call(kit, "GET", `/v1/studio/details-reports?${query}`, support.access));
  const reading = (reportId: string, who: Who = support) =>
    call(kit, "GET", `/v1/studio/details-reports/${reportId}`, who.access);
  const listening = (reportId: string, who: Who = support) =>
    call(kit, "GET", `/v1/studio/details-reports/${reportId}/recording`, who.access);
  const deciding = (
    reportId: string,
    outcome: "kept" | "hidden",
    who: Who = admin,
    key: string | null = randomUUID(),
  ) =>
    call(kit, "POST", `/v1/studio/details-reports/${reportId}/decision`, who.access, {
      payload: { outcome, reason: "Un numéro de téléphone y est donné" },
      headers: keyed(key),
    });
  const reported = async (detailsId: string, who?: Person) =>
    idOf(made(await reporting(detailsId, who ?? (await buyer(kit)))));

  it("as they were when reported, and never who reported them", async () => {
    const { at, rice } = await selling();
    const recordingId = await recorder.recorded(at, at.owner, { ms: 7_000 });
    const said = await saved(at, rice, { note: NOTE, recording_id: recordingId });
    const awa = await buyer(kit);
    const report = await reported(said["id"] as string, awa);
    const shown = {
      id: report,
      state: "open",
      details_id: said["id"],
      branch: expect.objectContaining({ id: at.branchId, merchant_id: at.merchantId }) as unknown,
      variant: { id: rice, title: expect.any(String) as unknown },
      shop_note: NOTE,
      voice: { seconds: 7 },
      saved_at: said["saved_at"],
      shown: true,
      hidden: false,
      reason: "contact_details",
      note: "Son numéro est dedans",
      received_at: instant(),
    };
    expect((await reading(report)).json()).toEqual(shown);
    expect((await reportsOf()).find((item) => item["id"] === report)).toEqual(shown);
    expect((await reading(report)).body).not.toContain(awa.id);
    expect((await listening(report)).json()).toMatchObject({
      url: expect.stringContaining(`checked/${recordingId}`) as unknown,
      seconds: 7,
    });
    // The shop changed them since: the report still has what was reported.
    await saved(at, rice, { note: "Autre chose" });
    expect((await reading(report)).json()).toEqual({ ...shown, shown: false });
    expect(
      codeOf(await listening(await reported(((await line(at, rice))["details"] as Json)["id"] as string))),
    ).toEqual([404, "NOT_FOUND"]);
  });

  it("is support's and an admin's to read, an admin's to decide, and nobody else's", async () => {
    const { details } = await selling();
    const report = await reported(details["id"] as string);
    const finance = await operator(kit, "finance");
    for (const who of [finance, await buyer(kit)]) {
      for (const answer of [
        await reading(report, who),
        await listening(report, who),
        await deciding(report, "kept", who),
      ]) {
        expect(codeOf(answer)).toEqual([403, "FORBIDDEN"]);
      }
    }
    expect(codeOf(await deciding(report, "kept", support))).toEqual([403, "FORBIDDEN"]);
    expect(codeOf(await reading("drp_nowhere"))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await deciding("drp_nowhere", "kept"))).toEqual([404, "NOT_FOUND"]);
    expect(codeOf(await deciding(report, "kept", admin, null))).toEqual([422, "INVALID_REQUEST", "Idempotency-Key"]);
  });

  it("counts the open ones on its overview, for whom the queue is", async () => {
    const count = async (who: Who) =>
      (await call(kit, "GET", "/v1/studio/overview", who?.access)).json<Json>()["details_reports"];
    const before = (await count(support)) as number;
    const { details } = await selling();
    const report = await reported(details["id"] as string);
    expect(await count(admin)).toBe(before + 1);
    expect(await count(await operator(kit, "finance"))).toBeUndefined();
    made(await deciding(report, "kept"));
    expect(await count(support)).toBe(before);
  });

  it("kept: every report of them is decided, they stay, and may be reported again", async () => {
    const { at, rice, details } = await selling();
    const id = details["id"] as string;
    const awa = await buyer(kit);
    const [first, second] = [await reported(id, awa), await reported(id)];
    const key = randomUUID();
    const answer = await deciding(first, "kept", admin, key);
    expect(made(answer)).toMatchObject({
      state: "decided",
      hidden: false,
      decision: { outcome: "kept", reason: "Un numéro de téléphone y est donné", decided_at: instant() },
    });
    expect((await reading(second)).json()).toMatchObject({ state: "decided", decision: { outcome: "kept" } });
    expect((await deciding(first, "kept", admin, key)).body).toBe(answer.body);
    expect(codeOf(await deciding(second, "hidden"))).toEqual([409, "STATE_CONFLICT"]);
    expect(await beside(at, rice)).toMatchObject({ id });
    expect(await reported(id, awa)).not.toBe(first);
  });

  it("hidden: gone from the price, the offers and the recording's address, for the staff too", async () => {
    const zone = await counter.area();
    const at = { ...(await counter.seller(zone.id, 3)), zoneId: zone.id };
    const screen = idOf(counter.hisense);
    await daily.follow(screen);
    const recordingId = await recorder.recorded(at);
    const said = await saved(
      at,
      screen,
      { note: NOTE, recording_id: recordingId },
      {
        price: { amount_xof: PRICE, expected_version: 0 },
      },
    );
    const id = said["id"] as string;
    const awa = await counter.shopper([zone.id]);
    const intent = await counter.published(awa);
    const offer = await counter.offered(intent, at);
    // Its own words since: the same recording with another note, then the same note alone.
    const recorded = await saved(at, screen, { note: "Écoutez", recording_id: recordingId });
    const noted = await saved(at, screen, { note: NOTE });
    const other = await reported(recorded["id"] as string);
    const report = await reported(id, awa);
    const version = (await versionAt(at, screen)) as number;
    const answer = made(await deciding(report, "hidden"));
    expect(answer).toMatchObject({ hidden: true, shown: false, decision: { outcome: "hidden" } });
    // What it hid with it, and their reports.
    expect((await kept(at, screen)).filter((row) => row.hidden).map((row) => row.id)).toEqual(
      expect.arrayContaining([id, recorded["id"], noted["id"]]),
    );
    expect((await reading(other)).json()).toMatchObject({ state: "decided", hidden: true });
    expect(await beside(at, screen)).toBeNull();
    for (const read of [await buyerReads(offer, awa), await branchReads(at, offer)]) {
      expect(read.statusCode).toBe(200);
      expect(read.body).not.toContain(NOTE);
      expect(read.json<Json>()["details"]).toBeUndefined();
    }
    for (const who of [awa, at.owner, undefined])
      expect(await hearing(id, who).then(codeOf)).toEqual([404, "NOT_FOUND"]);
    expect((await listening(report)).statusCode).toBe(200);
    expect(codeOf(await reporting(id, await buyer(kit)))).toEqual([404, "NOT_FOUND"]);
    // The shop reads that they were taken off; its price and its offer stand.
    const now = await line(at, screen);
    expect(now["details"]).toEqual({ ...noted, taken_off_at: instant() });
    expect((now["registration"] as Json)["version"]).toBe(version + 1);
    expect(codeOf(await saving(at, screen, { details: { note: "Neuf" }, expected_version: version }))).toEqual([
      409,
      "VERSION_CONFLICT",
      "expected_version",
    ]);
    // Sent back as they are, they stay taken off; the recording can't come back; other words may.
    expect(await saved(at, screen, { note: NOTE })).toEqual(now["details"]);
    expect(await beside(at, screen)).toBeNull();
    expect(codeOf(await saving(at, screen, { details: { recording_id: recordingId } }))).toEqual([
      404,
      "NOT_FOUND",
      "details.recording_id",
    ]);
    // An offer sent or revised meanwhile goes without.
    expect(made(await revising(at, offer, intent))["details"]).toBeUndefined();
    await saved(at, screen, { note: "Neuf, dans son carton" });
    expect(await beside(at, screen)).toMatchObject({ note: "Neuf, dans son carton" });
    const hidden = await kit.sql<Json[]>`
      SELECT payload FROM app.outbox_event WHERE event_type = 'product_details.hidden' AND payload ->> 'branch_id' = ${at.branchId}`;
    expect(hidden).toHaveLength(3);
  });

  it("hidden, they aren't in a retried answer either", async () => {
    const { at, awa, intent, said } = await offering();
    const key = randomUUID();
    const body = {
      branch_id: at.branchId,
      registration_id: idOf(at.registration),
      intent_revision: intent["revision"],
      quantity: 1,
      unit_price_xof: PRICE,
      fees: [FEE],
      valid_until: intent["expires_at"],
      warranty_months: 12,
    };
    const second = await counter.published(awa);
    const send = () =>
      call(kit, "POST", `/v1/intents/${idOf(second)}/offers`, at.owner.access, {
        payload: { ...body, intent_revision: second["revision"], valid_until: second["expires_at"] },
        headers: keyed(key),
      });
    const offer = made(await send());
    expect(offer["details"]).toMatchObject({ id: said["id"] });
    const declineKey = randomUUID();
    const decline = () =>
      call(kit, "POST", `/v1/offers/${idOf(offer)}/decline`, awa.access, {
        headers: { ...keyed(declineKey), "if-match": '"1"' },
      });
    expect(made(await decline())["details"]).toMatchObject({ id: said["id"] });
    made(await deciding(await reported(said["id"] as string), "hidden"));
    for (const answer of [await send(), await decline()]) {
      expect(made(answer)["id"]).toBe(offer["id"]);
      expect(answer.body).not.toContain(NOTE);
    }
  });

  it("waits for a save under way, and hides what it saved", async () => {
    const { at, rice, details } = await selling();
    const report = await reported(details["id"] as string);
    const version = (await versionAt(at, rice)) as number;
    const recordingId = await recorder.recorded(at);
    const [first, second] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.branch_product WHERE branch_id = ${at.branchId} AND variant_id = ${rice} FOR UPDATE`,
      () => saving(at, rice, { details: { note: NOTE, recording_id: recordingId }, expected_version: version }),
      () => deciding(report, "hidden"),
    );
    made(first);
    expect(made(second)).toMatchObject({ hidden: true });
    expect((await kept(at, rice)).map((row) => row.hidden)).toEqual([true, true]);
    expect(await beside(at, rice)).toBeNull();
  });

  it("hidden for its words: a recording it had, which another set of the product's still has, stays the shop's to save", async () => {
    const { at, rice, details } = await selling();
    const report = await reported(details["id"] as string);
    const recordingId = await recorder.recorded(at);
    const recorded = await saved(at, rice, { note: NOTE, recording_id: recordingId });
    const since = await saved(at, rice, { note: "Neuf", recording_id: recordingId });
    made(await deciding(report, "hidden"));
    expect(new Set((await kept(at, rice)).filter((row) => row.hidden).map((row) => row.id))).toEqual(
      new Set([details["id"], recorded["id"]]),
    );
    expect(await beside(at, rice)).toMatchObject({ id: since["id"] });
    const next = await saved(at, rice, { note: "Neuf, dans son carton", recording_id: recordingId });
    expect(next["voice"]).toMatchObject({ recording_id: recordingId });
    expect((await hearing(next["id"] as string)).statusCode).toBe(200);
  });

  it("waits for a report under way of anything it hides, and decides it too", async () => {
    const { at, rice, details } = await selling();
    const report = await reported(details["id"] as string);
    await saved(at, rice, {});
    const same = await saved(at, rice, { note: NOTE });
    const [late, answer] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.product_details WHERE id = ${same["id"] as string} FOR UPDATE`,
      async () => reporting(same["id"] as string, await buyer(kit)),
      () => deciding(report, "hidden"),
      () => {
        kit.clock.advance(1_000);
      },
    );
    made(late);
    expect(made(answer)).toMatchObject({ hidden: true });
    const queue = await reportsOf("state=decided&limit=100");
    expect(queue.map((one) => one["id"])).toContain(late.json<Json>()["id"]);
  });

  it("follows the registration a merge keeps, and lets the other's end", async () => {
    const [duplicate, target] = [await daily.pack(), await daily.pack()];
    const at = await daily.shop([]);
    const both = await daily.shop([]);
    const moved = await saved(at, duplicate, { note: NOTE });
    await saved(both, duplicate, { note: "Du doublon" });
    const stays = await saved(both, target, { note: "Du produit gardé" });
    await daily.merged(duplicate, target);
    expect((await line(await again(at), target))["details"]).toEqual(moved);
    expect((await line(both, target))["details"]).toEqual(stays);
    expect((await kept(both, duplicate)).map((row) => row.ended)).toEqual([true]);
  });
});

it("keeps a recording a product took, and removes one nobody took after a day", async () => {
  const at = await daily.shop([]);
  const rice = await daily.pack();
  const [taken, alone] = [await recorder.recorded(at), await recorder.recorded(at)];
  await saved(at, rice, { recording_id: taken });
  await saved(at, rice, {});
  kit.clock.advance(25 * HOUR_MS);
  await recorder.sweep();
  expect(kit.storage.objects.has(`monbro-private/checked/${taken}`)).toBe(true);
  expect(kit.storage.objects.has(`monbro-private/checked/${alone}`)).toBe(false);
  const later = await again(at);
  expect(codeOf(await recorder.reading(later, alone, later.owner))).toEqual([404, "NOT_FOUND"]);
});
