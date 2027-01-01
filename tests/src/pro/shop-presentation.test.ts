// What a shop says of itself on its page (updateBranch `presentation`; getPublicStorefront; ADR-099, FQ163; T1, T2, T6,
// T7, T9, T13, T14, T24, T46; docs/plans/stage-6-boutiques.md section "The rules of the presentation"): a note, a
// recording or both, saved with the branch's version; who reads and hears it, and until when; reports of it, and
// Studio's decision. What a set of details is, whatever it's on, is ../catalog/shop-details.test.ts's, and what the
// database refuses ../db/shop-details.test.ts's.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Recorder } from "../catalog/recordings.ts";
import { Counter, idOf, items, keyed, made, type Seller, type Who } from "../counter/counter.ts";
import { buyer, call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { DailyPrices } from "./daily-prices.ts";
import { addBranch, addLater, readyAddress, sendCheck, staff, verify } from "./shops.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const daily = new DailyPrices(counter);
const recorder = new Recorder(kit);
const NOTE = "Du neuf, essayé devant vous au comptoir.";

beforeAll(() => daily.setUp());
afterAll(async () => {
  await places.remove();
  await kit.close();
});

const FEATURES = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"] as const;
const instant = (ms = 0) => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + ms).toISOString();
const codeOf = (answer: LightMyRequestResponse) => {
  const body = answer.json<Json>();
  return [answer.statusCode, body["code"], ...(body["param"] === undefined ? [] : [body["param"]])];
};
const NOWHERE = [404, "NOT_FOUND"];
const read = (answer: LightMyRequestResponse): Json => {
  if (answer.statusCode !== 200) throw new Error(`shop-presentation: answered ${answer.body}`);
  return answer.json<Json>();
};

const branch = async (at: Seller, who: { access: string } = at.owner) =>
  read(await call(kit, "GET", `/v1/branches/${at.branchId}`, who.access));
/** What a change of the branch answers, from the version it has now unless said. */
const changing = async (at: Seller, body: Json, more: { who?: { access: string }; version?: unknown } = {}) =>
  call(kit, "PATCH", `/v1/branches/${at.branchId}`, (more.who ?? at.owner).access, {
    payload: body,
    headers: { "if-match": `"${String(more.version ?? (await branch(at))["version"])}"` },
  });
/** The branch once it says this of itself. */
const saying = async (at: Seller, presentation: Json) => read(await changing(at, { presentation }));
/** A shop that says this of itself, with the set's id. */
async function presented(presentation: Json = { note: NOTE }) {
  const at = await daily.shop([]);
  const said = (await saying(at, presentation))["presentation"] as Json;
  return { at, id: said["id"] as string };
}

const publicIdOf = async (at: Seller): Promise<string> => {
  const [row] = await kit.sql<{ public_id: string }[]>`SELECT public_id FROM app.branch WHERE id = ${at.branchId}`;
  return row?.public_id ?? "none";
};
const page = async (at: Seller, who?: Who) => call(kit, "GET", `/v1/storefronts/${await publicIdOf(at)}`, who?.access);
/** What guests read of it on the shop's page: undefined when the page says nothing. */
const shown = async (at: Seller) => (read(await page(at))["storefront"] as Json)["presentation"];
const hearing = (id: string, who?: Who) => call(kit, "GET", `/v1/product-details/${id}/recording`, who?.access);
const reporting = (id: string, who: Who) =>
  call(kit, "POST", `/v1/product-details/${id}/reports`, who?.access, {
    payload: { reason: "contact_details", note: "Son numéro est dedans" },
    headers: keyed(randomUUID()),
  });
const kept = (at: Seller) => kit.sql<{ note: string | null; ended: boolean; hidden: boolean }[]>`
  SELECT note, ended_at IS NOT NULL AS ended, hidden_at IS NOT NULL AS hidden FROM app.product_details
  WHERE branch_id = ${at.branchId} ORDER BY saved_at, id`;

describe("a shop says something of itself (updateBranch `presentation`; M20)", () => {
  it("keeps a note, a recording or both, whole at each save, and its version moves on", async () => {
    const at = await daily.shop([]);
    const first = await branch(at);
    expect(first["presentation"]).toBeUndefined();
    const noted = await saying(at, { note: `${NOTE}\u200B` });
    expect(noted).toEqual({
      ...first,
      presentation: { id: expect.stringMatching(/^pdt_/u) as unknown, note: NOTE, saved_at: instant() },
      version: (first["version"] as number) + 1,
    });
    kit.clock.advance(1_000);
    const recordingId = await recorder.recorded(at, at.owner, { ms: 18_000 });
    const both = (await saying(at, { note: NOTE, recording_id: recordingId }))["presentation"] as Json;
    expect(both).toMatchObject({ note: NOTE, voice: { recording_id: recordingId, seconds: 18 }, saved_at: instant() });
    expect(both["id"]).not.toBe((noted["presentation"] as Json)["id"]);
    expect((await saying(at, { recording_id: recordingId }))["presentation"]).toEqual({
      id: expect.any(String) as unknown,
      voice: { recording_id: recordingId, seconds: 18 },
      saved_at: instant(),
    });
    const emptied = await saying(at, {});
    expect(emptied["presentation"]).toBeUndefined();
    expect(emptied["version"]).toBe((first["version"] as number) + 4);
    expect(await kept(at)).toHaveLength(3);
  });

  it("changes nothing when it's the same or not sent, and goes with the shop's other changes in one save", async () => {
    const { at } = await presented();
    const before = await branch(at);
    expect(await saying(at, { note: NOTE })).toEqual(before);
    const moved = read(await changing(at, { landmark: "Près du marché" }));
    expect(moved["presentation"]).toEqual(before["presentation"]);
    const together = read(await changing(at, { name: "Chez Awa", presentation: { note: "Ouvert depuis 2019." } }));
    expect(together).toMatchObject({ name: "Chez Awa", presentation: { note: "Ouvert depuis 2019." } });
    expect(together["version"]).toBe((before["version"] as number) + 2);
  });

  it("refuses a phone number, a link, or a note with nothing to read, and keeps nothing of that save (T13)", async () => {
    const { at } = await presented();
    const before = await branch(at);
    for (const note of [
      "Appelez le 70 12 34 56",
      "Écrivez au +22670123456",
      "Tél. 70.12.34.56 ou venez",
      "Voir www.maison-awa.bf",
      "awa@example.com",
      "\u200b \u200b",
    ]) {
      const answer = await changing(at, { name: "Autre nom", presentation: { note } });
      expect(codeOf(answer), note).toEqual([422, "INVALID_REQUEST", "presentation.note"]);
    }
    expect(await branch(at)).toEqual(before);
    // What looks like one, and isn't: sizes, hours, an amount.
    const note = "Écrans 32, 43, 50, 55 pouces dès 125 000 F. Ouvert 08:00-18:00.";
    expect((await saying(at, { note }))["presentation"]).toMatchObject({ note });
  });

  it("takes only a ready recording of the caller's for that branch, said of nothing else", async () => {
    const at = await daily.shop([]);
    const elsewhere = { ...at, branchId: await addBranch(kit, at, at.zoneId, "Deuxième adresse") };
    const rice = await daily.pack();
    const ofRice = await recorder.recorded(at);
    made(
      await call(kit, "POST", `/v1/branches/${at.branchId}/product-saves`, at.owner.access, {
        payload: { variant_id: rice, condition: "new", expected_version: 0, details: { recording_id: ofRice } },
        headers: keyed(randomUUID()),
      }),
    );
    const waiting = (await recorder.ticket(at, at.owner, 2_000))["recording_id"] as string;
    const manager = await counter.manager(at);
    const cases: [string, unknown[]][] = [
      [waiting, [409, "MEDIA_NOT_READY", "presentation.recording_id"]],
      ["upl_nowhere", [404, "NOT_FOUND", "presentation.recording_id"]],
      [ofRice, [404, "NOT_FOUND", "presentation.recording_id"]],
      [await recorder.recorded(elsewhere), [404, "NOT_FOUND", "presentation.recording_id"]],
      [await recorder.recorded(at, manager), [404, "NOT_FOUND", "presentation.recording_id"]],
    ];
    for (const [recordingId, answer] of cases)
      expect(codeOf(await changing(at, { presentation: { recording_id: recordingId } })), recordingId).toEqual(answer);
    expect(await kept(at)).toEqual([]);
    // Nor may a product take the one the shop says of itself.
    const own = await recorder.recorded(at);
    await saying(at, { recording_id: own });
    const soap = await daily.pack();
    const taken = await call(kit, "POST", `/v1/branches/${at.branchId}/product-saves`, at.owner.access, {
      payload: { variant_id: soap, condition: "new", expected_version: 0, details: { recording_id: own } },
      headers: keyed(randomUUID()),
    });
    expect(codeOf(taken)).toEqual([404, "NOT_FOUND", "details.recording_id"]);
    // Asked for by both at once, a recording goes to one of them, and neither waits for the other for ever: the soap is
    // listed already, so its save would meet the branch only at its first price, once it has the recording.
    const saves = `/v1/branches/${at.branchId}/product-saves`;
    const listed = made(
      await call(kit, "POST", saves, at.owner.access, {
        payload: { variant_id: soap, condition: "new", expected_version: 0 },
        headers: keyed(randomUUID()),
      }),
    );
    const wanted = await recorder.recorded(at);
    const { version } = await branch(at);
    const [toPage, toSoap] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.branch WHERE id = ${at.branchId} FOR UPDATE`,
      () => changing(at, { presentation: { recording_id: wanted } }, { version }),
      () =>
        call(kit, "POST", saves, at.owner.access, {
          payload: {
            variant_id: soap,
            condition: "new",
            expected_version: (listed["product"] as Json)["version"],
            price: { amount_xof: 5_000, expected_version: 0 },
            details: { recording_id: wanted },
          },
          headers: keyed(randomUUID()),
        }),
    );
    expect(read(toPage)).toMatchObject({ presentation: { voice: { recording_id: wanted } } });
    expect(codeOf(toSoap)).toEqual([404, "NOT_FOUND", "details.recording_id"]);
    // A manager keeps the one the owner recorded, with other words.
    expect(
      read(await changing(at, { presentation: { note: NOTE, recording_id: wanted } }, { who: manager })),
    ).toMatchObject({
      presentation: { note: NOTE, voice: { recording_id: wanted } },
    });
  });

  it("is the owner's or a manager's to say, and the second of two pages open at once is told to read again", async () => {
    const { at } = await presented();
    const { version } = await branch(at);
    for (const role of ["sales_clerk", "cashier", "finance"] as const) {
      const who = await staff(kit, at.merchantId, at.branchId, role);
      expect(codeOf(await changing(at, { presentation: {} }, { who })), role).toEqual([403, "FORBIDDEN"]);
    }
    expect(codeOf(await changing(at, { presentation: {} }, { who: await buyer(kit) }))).toEqual(NOWHERE);
    const [first, second] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.branch WHERE id = ${at.branchId} FOR UPDATE`,
      () => changing(at, { presentation: { note: "Le premier" } }, { version }),
      () => changing(at, { presentation: { note: "Le second" } }, { version }),
    );
    expect(read(first)).toMatchObject({ presentation: { note: "Le premier" } });
    expect(second.statusCode).toBe(409);
    expect(second.json()).toMatchObject({ code: "VERSION_CONFLICT", current_version: (version as number) + 1 });
    expect(await shown(at)).toMatchObject({ note: "Le premier" });
  });

  it("leaves Studio's look at a new address as it was: it judges where the shop is, not what it says", async () => {
    const at = await daily.shop([]);
    const second = { ...at, branchId: await addLater(kit, at, at.zoneId, "Deuxième adresse") };
    await readyAddress(kit, at, second.branchId);
    made(await sendCheck(kit, at.owner.access, second.branchId));
    const looked = async () => {
      const [check] = await kit.sql<{ state: string; version: number }[]>`
        SELECT state, version FROM app.branch_check WHERE branch_id = ${second.branchId}`;
      return [check?.state, check?.version];
    };
    const [state, version] = await looked();
    expect(state).toBe("submitted");
    await saying(second, { note: NOTE });
    expect(await looked()).toEqual(["submitted", version]);
    read(await changing(second, { landmark: "Près du marché" }));
    expect(await looked()).toEqual(["submitted", (version as number) + 1]);
  });
});

describe("its recording's file (T14, FQ40)", () => {
  it("stays while the shop says it, past the day an unused one is kept", async () => {
    const at = await daily.shop([]);
    const [used, unused] = [await recorder.recorded(at), await recorder.recorded(at)];
    await saying(at, { recording_id: used });
    kit.clock.advance(25 * 3_600_000);
    await recorder.sweep();
    const states = await kit.sql<{ id: string; status: string }[]>`
      SELECT id, status FROM app.upload WHERE id IN (${used}, ${unused})`;
    expect(Object.fromEntries(states.map(({ id, status }) => [id, status]))).toEqual({
      [used]: "ready",
      [unused]: "discarded",
    });
  });
});

describe("who reads and hears it (getPublicStorefront, getStorefrontPreview, getShopRecording; T7, T9, T14)", () => {
  it("anyone, on the shop's page, without the recording's id; its staff on the branch and in the preview", async () => {
    const at = await daily.shop([]);
    const recordingId = await recorder.recorded(at, at.owner, { ms: 18_000 });
    const said = (await saying(at, { note: NOTE, recording_id: recordingId }))["presentation"] as Json;
    const buyersRead = { id: said["id"], note: NOTE, voice: { seconds: 18 } };
    for (const who of [undefined, await buyer(kit), at.owner]) {
      const answer = await page(at, who);
      expect((read(answer)["storefront"] as Json)["presentation"]).toEqual(buyersRead);
      expect(answer.body).not.toContain(recordingId);
    }
    const preview = read(await call(kit, "GET", `/v1/branches/${at.branchId}/storefront-preview`, at.owner.access));
    expect((preview["storefront"] as Json)["presentation"]).toEqual(buyersRead);
    expect((await branch(at, await counter.cashier(at)))["presentation"]).toEqual(said);
    const heard = await hearing(said["id"] as string);
    expect(read(heard)).toEqual({
      url: expect.stringContaining(`checked/${recordingId}`) as unknown,
      url_expires_at: instant(570_000),
      seconds: 18,
      server_time: instant(),
    });
    expect(heard.headers["cache-control"]).toBe("private, no-store");
  });

  it("nobody but its staff before the shop's page is published, and nobody on a page whose shop is suspended", async () => {
    const at = await daily.shop([]);
    const { id } = (await saying(at, { note: NOTE, recording_id: await recorder.recorded(at) }))[
      "presentation"
    ] as Json;
    const heard = async (who?: Who) => (await hearing(id as string, who)).statusCode;
    await verify(kit, at.merchantId, "submitted");
    expect(codeOf(await page(at))).toEqual(NOWHERE);
    expect(codeOf(await hearing(id as string))).toEqual(NOWHERE);
    expect(codeOf(await reporting(id as string, await buyer(kit)))).toEqual(NOWHERE);
    expect(await heard(at.owner)).toBe(200);
    await verify(kit, at.merchantId, "approved", ["answer_requests", "confirm_daily_prices"]);
    expect(await heard()).toBe(200);
    for (const feature of FEATURES) await counter.switched(feature, "branch", at.branchId, false);
    expect(await shown(at)).toBeUndefined();
    expect(await heard()).toBe(404);
    expect(await heard(at.owner)).toBe(200);
    // Heard just before, it can still be reported: the page itself still opens.
    made(await reporting(id as string, await buyer(kit)));
  });

  it("nobody but its staff while its zone is closed: a closed shop's page says nothing of itself (FQ166)", async () => {
    const at = await daily.shop([]);
    const { id } = (await saying(at, { note: NOTE, recording_id: await recorder.recorded(at) }))[
      "presentation"
    ] as Json;
    const heard = async (who?: Who) => (await hearing(id as string, who)).statusCode;
    const opens = (active: boolean) =>
      kit.sql`UPDATE app.zone SET active = ${active} WHERE id = (SELECT zone_id FROM app.branch WHERE id = ${at.branchId})`;
    expect([(await shown(at)) !== undefined, await heard()]).toEqual([true, 200]);
    await opens(false);
    expect(read(await page(at))["storefront"]).toMatchObject({ standing: "closed" });
    expect([await shown(at), await heard(), await heard(await buyer(kit))]).toEqual([undefined, 404, 404]);
    expect(await heard(at.owner)).toBe(200);
    const preview = read(await call(kit, "GET", `/v1/branches/${at.branchId}/storefront-preview`, at.owner.access));
    expect((preview["storefront"] as Json)["presentation"]).toMatchObject({ note: NOTE });
    await opens(true);
    expect([(await shown(at)) !== undefined, await heard()]).toEqual([true, 200]);
  });

  it("nobody once the shop said something else", async () => {
    const at = await daily.shop([]);
    const recordingId = await recorder.recorded(at);
    const before = (await saying(at, { recording_id: recordingId }))["presentation"] as Json;
    const now = (await saying(at, { note: NOTE, recording_id: recordingId }))["presentation"] as Json;
    expect(codeOf(await hearing(before["id"] as string))).toEqual(NOWHERE);
    expect(codeOf(await hearing(before["id"] as string, at.owner))).toEqual(NOWHERE);
    expect((await hearing(now["id"] as string)).statusCode).toBe(200);
  });

  it("nothing of it in Studio's page of the shop, nor in the list of shops", async () => {
    const { at } = await presented();
    const admin = await operator(kit, "admin");
    const shop = await call(kit, "GET", `/v1/studio/shops/${at.merchantId}`, admin.access);
    expect(shop.statusCode).toBe(200);
    expect(shop.body).not.toContain(NOTE);
    const list = await call(kit, "GET", `/v1/storefronts?zone_id=${at.zoneId}`, undefined);
    expect(items(list)).toHaveLength(1);
    expect(list.body).not.toContain(NOTE);
  });
});

describe("a report of it, and Studio's decision (reportShopDetails, decideStudioDetailsReport; S04)", () => {
  const reported = async (id: string, who?: Who) => idOf(made(await reporting(id, who ?? (await buyer(kit)))));
  const reports = async (path: string, role: "admin" | "support" = "support") =>
    call(kit, "GET", `/v1/studio/details-reports${path}`, (await operator(kit, role)).access);
  const deciding = async (reportId: string, outcome: "kept" | "hidden") =>
    call(kit, "POST", `/v1/studio/details-reports/${reportId}/decision`, (await operator(kit, "admin")).access, {
      payload: { outcome, reason: "Un numéro de téléphone y est donné" },
      headers: keyed(randomUUID()),
    });

  it("names the shop and no product, is never its own staff's to make, and lasts a day after a change", async () => {
    const at = await daily.shop([]);
    const recordingId = await recorder.recorded(at, at.owner, { ms: 7_000 });
    const said = (await saying(at, { note: NOTE, recording_id: recordingId }))["presentation"] as Json;
    const id = said["id"] as string;
    for (const who of [at.owner, await counter.cashier(at)])
      expect(codeOf(await reporting(id, who))).toEqual([403, "FORBIDDEN"]);
    const awa = await buyer(kit);
    const report = await reported(id, awa);
    const answer = {
      id: report,
      state: "open",
      details_id: id,
      branch: expect.objectContaining({ id: at.branchId, merchant_id: at.merchantId }) as unknown,
      shop_note: NOTE,
      voice: { seconds: 7 },
      saved_at: said["saved_at"],
      shown: true,
      hidden: false,
      reason: "contact_details",
      note: "Son numéro est dedans",
      received_at: instant(),
    };
    const one = await reports(`/${report}`);
    expect(read(one)).toEqual(answer);
    expect(one.body).not.toContain(awa.id);
    expect(items(await reports("?limit=100")).find((item) => item["id"] === report)).toEqual(answer);
    expect(read(await reports(`/${report}/recording`))).toMatchObject({ seconds: 7 });
    await saying(at, {});
    kit.clock.advance(86_400_000 - 1);
    await reported(id);
    kit.clock.advance(1);
    expect(codeOf(await reporting(id, await buyer(kit)))).toEqual(NOWHERE);
  });

  it("kept: it stays as it is, and the shop's version too", async () => {
    const { at, id } = await presented();
    const before = await branch(at);
    expect(made(await deciding(await reported(id), "kept"))).toMatchObject({ state: "decided", hidden: false });
    expect(await branch(at)).toEqual(before);
    expect(await shown(at)).toEqual({ id, note: NOTE });
  });

  it("hidden: gone from the page and the recording's address with what says the same, and the shop may say something else", async () => {
    const at = await daily.shop([]);
    const recordingId = await recorder.recorded(at);
    const rice = await daily.pack();
    // The shop's product says the same words: that report isn't of them.
    const ofRice = made(
      await call(kit, "POST", `/v1/branches/${at.branchId}/product-saves`, at.owner.access, {
        payload: { variant_id: rice, condition: "new", expected_version: 0, details: { note: NOTE } },
        headers: keyed(randomUUID()),
      }),
    );
    const first = (await saying(at, { note: NOTE, recording_id: recordingId }))["presentation"] as Json;
    const other = await reported(first["id"] as string);
    kit.clock.advance(1_000);
    const last = await saying(at, { recording_id: recordingId });
    const id = (last["presentation"] as Json)["id"] as string;
    const report = await reported(id);
    const { version } = last;
    const answer = made(await deciding(report, "hidden"));
    expect(answer).toMatchObject({ state: "decided", hidden: true, decision: { outcome: "hidden" } });
    expect(answer["variant"]).toBeUndefined();
    expect(read(await reports(`/${other}`))).toMatchObject({ state: "decided", hidden: true });
    expect(await kept(at)).toEqual([
      { note: NOTE, ended: true, hidden: true },
      { note: null, ended: false, hidden: true },
    ]);
    expect(await shown(at)).toBeUndefined();
    for (const who of [undefined, at.owner]) expect(codeOf(await hearing(id, who))).toEqual(NOWHERE);
    expect((await reports(`/${report}/recording`)).statusCode).toBe(200);
    const [product] = await kit.sql<{ hidden: boolean }[]>`
      SELECT hidden_at IS NOT NULL AS hidden FROM app.product_details WHERE id = ${(ofRice["details"] as Json)["id"] as string}`;
    expect(product?.hidden).toBe(false);
    // The shop reads that it was taken off, and a page read before can't save over it.
    const now = await branch(at);
    const decidedAt = (answer["decision"] as Json)["decided_at"];
    expect(now["presentation"]).toEqual({ ...(last["presentation"] as Json), taken_off_at: decidedAt });
    expect(now["version"]).toBe((version as number) + 1);
    expect(codeOf(await changing(at, { presentation: { note: "Neuf" } }, { version }))).toEqual([
      409,
      "VERSION_CONFLICT",
    ]);
    const preview = await call(kit, "GET", `/v1/branches/${at.branchId}/storefront-preview`, at.owner.access);
    expect((read(preview)["storefront"] as Json)["presentation"]).toBeUndefined();
    // Sent back as it is, alone or with another change of the shop, it stays taken off; that recording can't come back;
    // other words may.
    expect(await saying(at, { recording_id: recordingId })).toEqual(now);
    const renamed = read(
      await changing(at, { landmark: "Près du marché", presentation: { recording_id: recordingId } }),
    );
    expect(renamed).toMatchObject({ landmark: "Près du marché", presentation: now["presentation"] });
    expect(await shown(at)).toBeUndefined();
    expect(codeOf(await changing(at, { presentation: { note: "Écoutez", recording_id: recordingId } }))).toEqual([
      404,
      "NOT_FOUND",
      "presentation.recording_id",
    ]);
    await saying(at, { note: "Ouvert depuis 2019." });
    expect(await shown(at)).toMatchObject({ note: "Ouvert depuis 2019." });
    const events = await kit.sql<{ payload: Json }[]>`
      SELECT payload FROM app.outbox_event
      WHERE event_type = 'product_details.hidden' AND payload ->> 'branch_id' = ${at.branchId}`;
    expect(events).toHaveLength(2);
    for (const { payload } of events) expect(Object.keys(payload).sort()).toEqual(["branch_id", "details_id"]);
  });

  it("waits for a save under way, and hides what it saved with the same words", async () => {
    const { at, id } = await presented();
    const report = await reported(id);
    const recordingId = await recorder.recorded(at);
    const { version } = await branch(at);
    const [saved, decided] = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.branch WHERE id = ${at.branchId} FOR UPDATE`,
      () => changing(at, { presentation: { note: NOTE, recording_id: recordingId } }, { version }),
      () => deciding(report, "hidden"),
    );
    expect(saved.statusCode).toBe(200);
    expect(made(decided)).toMatchObject({ hidden: true });
    expect((await kept(at)).map(({ hidden }) => hidden)).toEqual([true, true]);
    expect(await shown(at)).toBeUndefined();
  });
});
