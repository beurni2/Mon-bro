// What's new on a buyer's requests (listMyIntents' `news`, markIntentSeen; B08 / Nouvelle offre; spec §3;
// docs/plans/stage-2-request-news.md; T1, T7, T8, T54): the offers they could reserve now at a version they
// haven't had, revised or new, and the shops' messages they haven't read, until their own command marks what
// was on their page. A read marks nothing, a mark only moves forward, and no shop's answer changes.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BUDGET, Counter, idOf, items, keyed, made, PRICE, refusalOf, TOTAL } from "../counter/counter.ts";
import type { Person, Seller, Who } from "../counter/counter.ts";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { verify } from "../pro/shops.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const DAY_MS = 86_400_000;

beforeAll(async () => {
  await counter.setUp();
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

/** The request in its buyer's list. */
async function listed(who: Person, intentId: string): Promise<Json> {
  const answer = await call(kit, "GET", "/v1/me/intents", who.access);
  expect(answer.statusCode, answer.body).toBe(200);
  return items(answer).find((item) => item["id"] === intentId) ?? {};
}
const newsIn = async (who: Person, intentId: string) => (await listed(who, intentId))["news"];

const mark = (who: Who, intentId: string, payload: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/intents/${intentId}/seen`, who?.access, { payload, headers: keyed(key) });

/** `who` marks `offer` at its version: what's still new. */
const had = async (who: Person, offer: Json) =>
  made(
    await mark(who, offer["intent_id"] as string, { offers: [{ offer_id: offer["id"], version: offer["version"] }] }),
  )["news"];

/** The shop's next version of `offer`, answering `revision`, at `price`, valid as long unless said. */
const revised = async (at: Seller, offer: Json, price: number, revision = 1, until?: string): Promise<Json> =>
  made(
    await call(kit, "POST", `/v1/branches/${at.branchId}/offers/${idOf(offer)}/revisions`, at.owner.access, {
      payload: {
        intent_revision: revision,
        quantity: 1,
        unit_price_xof: price,
        fees: [],
        valid_until: until ?? offer["valid_until"],
        warranty_months: 12,
      },
      headers: { ...keyed(randomUUID()), "if-match": `"${String(offer["version"])}"` },
    }),
  );

/** The buyer changes the request's `body` at its version now. */
async function edited(who: Person, intentId: string, body: Json): Promise<void> {
  const intent = (await call(kit, "GET", `/v1/intents/${intentId}`, who.access)).json<Json>();
  const answer = await call(kit, "PATCH", `/v1/intents/${intentId}`, who.access, {
    payload: body,
    headers: { "if-match": `"${String(intent["version"])}"` },
  });
  expect(answer.statusCode, answer.body).toBe(200);
}

/** The shop's thread with the request's buyer, opened by it. */
const opened = async (at: Seller, intentId: string): Promise<string> =>
  idOf(
    made(
      await call(kit, "POST", `/v1/intents/${intentId}/threads`, at.owner.access, {
        payload: { branch_id: at.branchId },
        headers: keyed(randomUUID()),
      }),
    ),
  );

/** A message sent now by the shop, or by the buyer without one; the clock a second later. */
async function said(who: Person, threadId: string, body: string, at?: Seller): Promise<Json> {
  const message = made(
    await call(kit, "POST", `/v1/threads/${threadId}/messages`, who.access, {
      payload: { body, ...(at === undefined ? {} : { branch_id: at.branchId }) },
      headers: keyed(randomUUID()),
    }),
  );
  kit.clock.advance(1_000);
  return message;
}

const placeOf = (offer: Json) => offer["branch"] as Json;

/** A zone, two shops in it with units, and a buyer's published request. */
async function scene(overrides: Json = {}) {
  const zone = await counter.area();
  const [first, second] = [await counter.seller(zone.id, 2), await counter.seller(zone.id, 2)];
  const awa = await counter.shopper([zone.id]);
  const intent = await counter.published(awa, overrides);
  return { zone, first, second, awa, intent, id: idOf(intent) };
}

describe("a request's news (listMyIntents, markIntentSeen; B08; spec §3)", () => {
  it("counts the offers the buyer hasn't had, the branch named when it's one; a read marks nothing, a mark takes off what it names, and a revision comes back as revised (T54)", async () => {
    const { first, second, awa, intent, id } = await scene();
    expect(await listed(awa, id)).not.toHaveProperty("news");
    const one = await counter.offered(intent, first);
    expect(await newsIn(awa, id)).toEqual({ offers: { count: 1, revised: 0, branch: placeOf(one) } });
    const two = await counter.offered(intent, second);
    expect(await newsIn(awa, id)).toEqual({ offers: { count: 2, revised: 0 } });
    // Its page of offers, and one opened: still new until the buyer's own command (never a read).
    await call(kit, "GET", `/v1/intents/${id}/matches`, awa.access);
    await call(kit, "GET", `/v1/offers/${idOf(one)}`, awa.access);
    expect(await newsIn(awa, id)).toEqual({ offers: { count: 2, revised: 0 } });
    // One marked: the other's branch is named again; both: nothing new, and no `news`.
    expect(await had(awa, one)).toEqual({ offers: { count: 1, revised: 0, branch: placeOf(two) } });
    expect(await had(awa, two)).toBeUndefined();
    expect(await listed(awa, id)).toMatchObject({ offers_received: 2 });
    expect(await listed(awa, id)).not.toHaveProperty("news");
    // Revised by its shop: new again, as revised, until the new version is marked. The old one's mark sent
    // again, by a page kept or another phone, takes nothing back.
    const next = await revised(first, one, PRICE - 1_000);
    const again = { offers: { count: 1, revised: 1, branch: placeOf(one) } };
    expect(await newsIn(awa, id)).toEqual(again);
    expect(await had(awa, one)).toEqual(again);
    expect(await had(awa, next)).toBeUndefined();
    expect(await had(awa, one)).toBeUndefined();
    expect(await listed(awa, id)).not.toHaveProperty("news");
  });

  it("counts only the offers the buyer could reserve now: none withdrawn, to reconfirm or expired, none while the request is reserved, and all of them again once it's free (T1, T26)", async () => {
    const { first, second, awa, intent, id } = await scene();
    const one = await counter.offered(intent, first);
    const two = await counter.offered(intent, second);
    const reservation = await counter.reserved(awa, one);
    expect(await listed(awa, id)).toMatchObject({ state: "reserved" });
    expect(await listed(awa, id)).not.toHaveProperty("news");
    made(
      await call(kit, "POST", `/v1/reservations/${idOf(reservation)}/cancellation`, awa.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": `"${String(reservation["version"])}"` },
      }),
    );
    expect(await newsIn(awa, id)).toEqual({ offers: { count: 2, revised: 0 } });
    made(
      await call(kit, "POST", `/v1/branches/${second.branchId}/offers/${idOf(two)}/withdrawal`, second.owner.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": '"1"' },
      }),
    );
    expect(await newsIn(awa, id)).toEqual({ offers: { count: 1, revised: 0, branch: placeOf(one) } });
    // A material edit: it waits for its shop, then comes back, never had before.
    await edited(awa, id, { warranty: "required" });
    expect(await listed(awa, id)).not.toHaveProperty("news");
    await revised(first, one, PRICE, 2);
    expect(await newsIn(awa, id)).toEqual({ offers: { count: 1, revised: 0, branch: placeOf(one) } });
    // Past its validity, which is the request's own end.
    kit.clock.advance(8 * DAY_MS);
    const later = await counter.again(awa);
    expect(await listed(later, id)).toMatchObject({ state: "expired" });
    expect(await listed(later, id)).not.toHaveProperty("news");
  });

  it("counts them again from the end of a hold, whatever the release has done (T1)", async () => {
    const { first, awa, intent, id } = await scene();
    const offer = await counter.offered(intent, first);
    const reservation = await counter.reserved(awa, offer);
    expect(await listed(awa, id)).not.toHaveProperty("news");
    kit.clock.set(reservation["deadline"] as string);
    expect(await newsIn(await counter.again(awa), id)).toEqual({
      offers: { count: 1, revised: 0, branch: placeOf(offer) },
    });
  });

  it("leaves out an offer its registration no longer stands behind, one past its own validity and one the buyer declined; none once the request is fulfilled (T1, T27, T65)", async () => {
    const { zone, first, second, awa, intent, id } = await scene();
    const one = await counter.offered(intent, first);
    const two = await counter.offered(intent, second);
    const third = await counter.seller(zone.id, 2);
    const three = await counter.offered(intent, third);
    expect(await newsIn(awa, id)).toEqual({ offers: { count: 3, revised: 0 } });
    // Paused in Mes produits, its offer reads withdrawn.
    await counter.paused(second);
    expect(await newsIn(awa, id)).toEqual({ offers: { count: 2, revised: 0 } });
    // Its shop no longer allowed to answer requests, the predicate's part alone.
    await verify(kit, first.merchantId, "approved", ["confirm_daily_prices"]);
    expect(await newsIn(awa, id)).toEqual({ offers: { count: 1, revised: 0, branch: placeOf(three) } });
    await verify(kit, first.merchantId, "approved", ["answer_requests"]);
    // Declined.
    made(
      await call(kit, "POST", `/v1/offers/${idOf(three)}/decline`, awa.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": '"1"' },
      }),
    );
    expect(await newsIn(awa, id)).toEqual({ offers: { count: 1, revised: 0, branch: placeOf(one) } });
    // Valid for one hour from now, on a request open for days.
    const until = new Date(Number(kit.clock.peek().epochMicroseconds / 1000n) + 3_600_000).toISOString();
    const short = await revised(first, one, PRICE, 1, until);
    expect(await newsIn(awa, id)).toEqual({ offers: { count: 1, revised: 0, branch: placeOf(one) } });
    kit.clock.set(until);
    const later = await counter.again(awa);
    expect(await listed(later, id)).toMatchObject({ state: "active" });
    expect(await listed(later, id)).not.toHaveProperty("news");
    // Valid again and bought: the request fulfilled, nothing is new on it, though the offer was never marked.
    const shop = { ...first, owner: await counter.again(first.owner) };
    const again = await revised(shop, { ...short, valid_until: intent["expires_at"] }, PRICE);
    expect(await newsIn(later, id)).toEqual({ offers: { count: 1, revised: 0, branch: placeOf(one) } });
    const bought = await counter.reserved(later, { ...again, id: idOf(one) });
    made(
      await call(kit, "POST", `/v1/purchases/${String(bought["purchase_id"])}/redeem`, shop.owner.access, {
        payload: {
          branch_id: shop.branchId,
          code: await counter.codeOf(later, bought),
          expected_balance_xof: again["total_xof"],
          counter_receipt_reference: "Reçu 0042",
        },
        headers: keyed(randomUUID()),
      }),
    );
    expect(await listed(later, id)).toMatchObject({ state: "fulfilled" });
    expect(await listed(later, id)).not.toHaveProperty("news");
    expect(two["state"]).toBe("sent");
  });

  it("names the shop whose two offers are new, the same product new and used", async () => {
    const { first, awa, intent, id } = await scene({ condition: "either" });
    const one = await counter.offered(intent, first);
    const registered = made(
      await call(kit, "POST", `/v1/branches/${first.branchId}/products`, first.owner.access, {
        payload: {
          selections: [{ variant_id: idOf(counter.hisense), condition: "used", availability: "available" }],
          confirmed: true,
        },
        headers: keyed(randomUUID()),
      }),
    );
    const registration = ((registered["results"] as Json[])[0] as Json)["registration"] as Json;
    made(await counter.recorded(first, { condition: "used", reason: "received", quantity: 1 }));
    await counter.offered(intent, { ...first, registration });
    expect(await newsIn(awa, id)).toEqual({ offers: { count: 2, revised: 0, branch: placeOf(one) } });
    expect(await had(awa, one)).toEqual({ offers: { count: 1, revised: 0, branch: placeOf(one) } });
  });

  it("keeps the later mark, whichever of two phones' marks comes first (T54)", async () => {
    const { first, second, awa, intent, id } = await scene();
    const [one, two] = [await counter.offered(intent, first), await counter.offered(intent, second)];
    const [next, last] = [await revised(first, one, PRICE - 1_000), await revised(second, two, PRICE - 1_000)];
    const shown = (offers: readonly Json[]) => ({
      offers: offers.map((offer) => ({ offer_id: offer["id"], version: offer["version"] })),
    });
    // One offer named twice, as a page and its details may: the later version kept, whichever comes first.
    const twice = [2, 1, 2].map((version) => ({ offer_id: next["id"], version }));
    expect(made(await mark(awa, id, { offers: twice }))["news"]).toEqual({
      offers: { count: 1, revised: 0, branch: placeOf(two) },
    });
    // Old and new pages, their offers in opposite orders, at once.
    const pages = [shown([one, two]), shown([last, next]), shown([next, last]), shown([two, one])];
    const answers = await Promise.all([...pages, ...pages].map((page) => mark(awa, id, page)));
    expect(answers.map((answer) => answer.statusCode)).toEqual(answers.map(() => 201));
    expect(await listed(awa, id)).not.toHaveProperty("news");
  });

  it("never tells of an offer above the budget: marking it changes nothing, and it's new, not revised, once the buyer can see it (T7, T8)", async () => {
    const { first, second, awa, intent, id } = await scene({ max_total_xof: TOTAL - 1 });
    const above = await counter.offered(intent, first);
    expect(await listed(awa, id)).toMatchObject({ offers_received: 0 });
    expect(await listed(awa, id)).not.toHaveProperty("news");
    // Named by its id all the same: it answers exactly as for an unknown one, and marks nothing.
    const marked = await mark(awa, id, { offers: [{ offer_id: above["id"], version: 1 }] });
    const unknown = await mark(awa, id, {
      offers: [{ offer_id: `off_${randomUUID().replaceAll("-", "")}`, version: 1 }],
    });
    expect(marked.statusCode).toBe(201);
    expect({ ...marked.json<Json>(), server_time: "" }).toEqual({ ...unknown.json<Json>(), server_time: "" });
    // The budget raised: new to the buyer.
    await edited(awa, id, { max_total_xof: BUDGET });
    const shown = { offers: { count: 1, revised: 0, branch: placeOf(above) } };
    expect(await newsIn(awa, id)).toEqual(shown);
    // Another shop's, above the budget again, then lowered by its shop under it: new as well.
    await edited(awa, id, { max_total_xof: TOTAL - 1 });
    // Above it again, an offer isn't marked, whichever version is named.
    const other = await counter.offered(intent, second);
    await mark(awa, id, { offers: [{ offer_id: other["id"], version: 1 }] });
    const under = await revised(second, other, PRICE - 10_000);
    const fresh = { offers: { count: 1, revised: 0, branch: placeOf(other) } };
    expect(await newsIn(awa, id)).toEqual(fresh);
    await revised(second, under, PRICE * 2);
    expect(await listed(awa, id)).not.toHaveProperty("news");
    expect(made(await mark(awa, id, { offers: [{ offer_id: other["id"], version: 2 }] }))).not.toHaveProperty("news");
    await edited(awa, id, { max_total_xof: PRICE * 3 });
    expect(await newsIn(awa, id)).toMatchObject({ offers: { count: 2, revised: 0 } });
  });

  it("counts no offer on a request Studio removed, and its messages still (FQ74)", async () => {
    const { first, awa, intent, id } = await scene();
    const offer = await counter.offered(intent, first);
    const threadId = await opened(first, id);
    await said(first.owner, threadId, "Bonjour, disponible tout de suite.", first);
    const messages = { count: 1, branch: placeOf(offer), thread_id: threadId };
    expect(await newsIn(awa, id)).toEqual({ offers: { count: 1, revised: 0, branch: placeOf(offer) }, messages });
    const reported = await call(kit, "POST", `/v1/branches/${first.branchId}/leads/${id}/reports`, first.owner.access, {
      payload: { reason: "contact_details" },
      headers: keyed(randomUUID()),
    });
    expect(reported.statusCode, reported.body).toBeLessThan(300);
    const studio = await operator(kit, "admin");
    const preview = await call(kit, "POST", "/v1/studio/intent-removal-previews", studio.access, {
      payload: { intent_id: id },
    });
    made(
      await call(kit, "POST", "/v1/studio/intent-removals", studio.access, {
        payload: { preview_id: preview.json<Json>()["preview_id"], reason: "Coordonnées dans la description" },
        headers: keyed(randomUUID()),
      }),
    );
    expect(await listed(awa, id)).toMatchObject({ state: "removed" });
    expect(await newsIn(awa, id)).toEqual({ messages });
  });

  it("reads what's new again for a repeat of the key: never the shop its first answer named, once above the budget (T8, T54)", async () => {
    const { first, second, awa, intent, id } = await scene();
    const [one, two] = [await counter.offered(intent, first), await counter.offered(intent, second)];
    const key = randomUUID();
    const page = { offers: [{ offer_id: one["id"], version: 1 }] };
    expect(made(await mark(awa, id, page, key))["news"]).toEqual({
      offers: { count: 1, revised: 0, branch: placeOf(two) },
    });
    const over = await revised(second, two, PRICE * 2);
    expect(made(await mark(awa, id, page, key))).not.toHaveProperty("news");
    // Nor does it mark the version sent since.
    await revised(first, one, PRICE - 1_000);
    await revised(second, over, PRICE);
    expect(made(await mark(awa, id, page, key))["news"]).toEqual({ offers: { count: 2, revised: 1 } });
  });

  it("answers a guessed older version alike whether it was above the budget or not (T8)", async () => {
    const answers = [];
    for (const price of [PRICE - 5_000, BUDGET]) {
      const { first, awa, intent, id } = await scene({ max_total_xof: TOTAL });
      const offer = await revised(first, await counter.offered(intent, first), price);
      const now = await revised(first, offer, PRICE - 10_000);
      const guessed = made(await mark(awa, id, { offers: [{ offer_id: now["id"], version: 2 }] }))["news"] as Json;
      answers.push({ ...(guessed["offers"] as Json), branch: "" });
    }
    expect(answers[0]).toEqual({ count: 1, revised: 1, branch: "" });
    expect(answers[1]).toEqual(answers[0]);
  });

  it("counts the shops' messages the buyer hasn't read, with the thread when it's one: none of the buyer's own or hidden by Studio, on a closed request too; a mark goes up to the message named", async () => {
    const { first, second, awa, intent, id } = await scene();
    const one = await counter.offered(intent, first);
    await had(awa, one);
    const threadId = await opened(first, id);
    const hello = await said(first.owner, threadId, "Bonjour, l'écran est en rayon.", first);
    const more = await said(first.owner, threadId, "Nous fermons à 18 h.", first);
    const mine = await said(awa, threadId, "Merci, je passe demain.");
    const fromFirst = (count: number) => ({ messages: { count, branch: placeOf(one), thread_id: threadId } });
    expect(await newsIn(awa, id)).toEqual(fromFirst(2));
    // The buyer's own message, on their page before a shop's earlier one, marks nothing.
    expect(made(await mark(awa, id, { message_id: mine["id"] }))["news"]).toEqual(fromFirst(2));
    // Reading the thread marks nothing; the first message named leaves the second.
    await call(kit, "GET", `/v1/threads/${threadId}/messages`, awa.access);
    expect(made(await mark(awa, id, { message_id: hello["id"] }))["news"]).toEqual(fromFirst(1));
    // Another shop's message: two threads, no branch and no thread named.
    const otherThread = await opened(second, id);
    const other = await said(second.owner, otherThread, "Nous l'avons aussi.", second);
    expect(await newsIn(awa, id)).toEqual({ messages: { count: 2 } });
    // Hidden by Studio, it isn't counted.
    await kit.sql`UPDATE app.thread_message SET hidden_at = sent_at WHERE id = ${idOf(other)}`;
    expect(await newsIn(awa, id)).toEqual(fromFirst(1));
    // Closed, the request still says what wasn't read; marked, nothing is, and an older mark takes nothing back.
    const now = (await call(kit, "GET", `/v1/intents/${id}`, awa.access)).json<Json>();
    made(
      await call(kit, "POST", `/v1/intents/${id}/closure`, awa.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": `"${String(now["version"])}"` },
      }),
    );
    expect(await newsIn(awa, id)).toEqual(fromFirst(1));
    expect(made(await mark(awa, id, { message_id: more["id"] }))).not.toHaveProperty("news");
    expect(made(await mark(awa, id, { message_id: hello["id"] }))).not.toHaveProperty("news");
    expect(await listed(awa, id)).not.toHaveProperty("news");
  });

  it("is the buyer's alone: anyone else NOT_FOUND as for a missing request, another request's offers and messages left out; one answer per key; no shop's answer changes (T6, T7, T9, T54)", async () => {
    const { zone, first, awa, intent, id } = await scene();
    const offer = await counter.offered(intent, first);
    const threadId = await opened(first, id);
    const message = await said(first.owner, threadId, "Bonjour, l'écran est en rayon.", first);
    const body = { offers: [{ offer_id: offer["id"], version: 1 }], message_id: message["id"] };
    const missing = await mark(awa, `int_${randomUUID().replaceAll("-", "")}`, body);
    expect(missing.statusCode).toBe(404);
    const ben = await counter.shopper([zone.id]);
    for (const who of [ben, first.owner]) {
      for (const key of [randomUUID(), null]) {
        const answer = await mark(who, id, body, key);
        expect([answer.statusCode, refusalOf(answer)]).toEqual([404, refusalOf(missing)]);
      }
    }
    expect((await mark(undefined, id, body)).statusCode).toBe(401);
    expect((await mark(awa, id, body, null)).json<Json>()).toMatchObject({ code: "INVALID_REQUEST" });
    expect((await mark(awa, id, {})).statusCode).toBe(422);
    // A version no offer can have is refused, never an error of the server's.
    for (const version of [0, 2_147_483_648, 1e21]) {
      expect((await mark(awa, id, { offers: [{ offer_id: offer["id"], version }] })).statusCode).toBe(422);
    }
    expect(made(await mark(awa, id, { offers: [{ offer_id: offer["id"], version: 2_147_483_647 }] }))).toMatchObject({
      news: { offers: { count: 1 } },
    });
    // Ben names Awa's on his own request: left out without a word, and still new for Awa.
    const his = idOf(await counter.published(ben));
    expect(made(await mark(ben, his, body))).not.toHaveProperty("news");
    const shop = () =>
      Promise.all([
        call(kit, "GET", `/v1/branches/${first.branchId}/offers/${idOf(offer)}`, first.owner.access),
        call(kit, "GET", `/v1/branches/${first.branchId}/leads/${id}`, first.owner.access),
        call(kit, "GET", `/v1/threads/${threadId}/messages`, first.owner.access),
      ]).then((answers) => answers.map((answer) => answer.body));
    const before = await shop();
    const news = { offers: { count: 1, revised: 0 }, messages: { count: 1, thread_id: threadId } };
    expect(await newsIn(awa, id)).toMatchObject(news);
    // Marked once under its key: a repeat marks nothing more, and another body under it is refused.
    const key = randomUUID();
    const marked = await mark(awa, id, body, key);
    expect(made(marked)).not.toHaveProperty("news");
    expect((await mark(awa, id, body, key)).body).toBe(marked.body);
    kit.clock.advance(1_000);
    expect((await mark(awa, id, { message_id: message["id"] }, key)).json<Json>()["code"]).toBe("IDEMPOTENCY_MISMATCH");
    kit.clock.advance(-1_000);
    expect(await shop()).toEqual(before);
  });
});
