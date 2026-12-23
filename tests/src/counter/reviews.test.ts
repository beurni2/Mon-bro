// Reviews of a purchase handed over (slice 6's second part, docs/plans/stage-2-reviews.md section 4; spec
// §14, §20; B24; FQ44, FQ70; T7, T8, T13, T20, T46, T54): the buyer's one review, after the handover, five
// ratings apart, dated by the handover's month; the branch's owner and managers reading every review of
// the branch, responding once and reporting one to Studio; nothing a shop does edits or removes a review;
// and the database keeping all of it.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { Counter, idOf, items, keyed, made, refusalOf, type Seller, type Who } from "./counter.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const REFUSED = "23000";

const RATINGS = { price_compliance: 5, accuracy: 4, availability: 3, service: 2, collection: 1 };
const REVIEW_TEXT = "Écran conforme, retrait rapide.";
const MY_REVIEW_KEYS = ["id", ...Object.keys(RATINGS), "text", "purchase_month", "hidden", "created_at"];
const BRANCH_REVIEW_KEYS = ["id", ...Object.keys(RATINGS), "text", "purchase_month", "branch", "hidden", "reported"];

const review = (
  who: Who,
  purchaseId: string,
  body: Json = { ...RATINGS, text: REVIEW_TEXT },
  key: string | null = randomUUID(),
) => call(kit, "POST", `/v1/purchases/${purchaseId}/review`, who?.access, { payload: body, headers: keyed(key) });
const purchase = (who: Who, purchaseId: string) => call(kit, "GET", `/v1/purchases/${purchaseId}`, who?.access);
const myPurchases = (who: Who) => call(kit, "GET", "/v1/me/purchases", who?.access);
const branchReviews = (who: Who, branchId: string, query = "") =>
  call(kit, "GET", `/v1/branches/${branchId}/reviews${query}`, who?.access);
const respond = (who: Who, branchId: string, reviewId: string, text: string, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/branches/${branchId}/reviews/${reviewId}/response`, who?.access, {
    payload: { text },
    headers: keyed(key),
  });
const report = (who: Who, branchId: string, reviewId: string, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/branches/${branchId}/reviews/${reviewId}/reports`, who?.access, {
    payload: { reason: "abusive", note: "Propos insultants" },
    headers: keyed(key),
  });
const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];

/** A purchase at a fresh shop, handed over: the shop, the buyer, the purchase and its receipt's handover time. */
async function handed(at?: Seller, zoneId?: string) {
  if (at === undefined || zoneId === undefined) {
    const world = await counter.world();
    const value = await counter.handedOver(world.at, world.purchaseId, world.code);
    return { ...world, handedOverAt: (value["receipt"] as Json)["handed_over_at"] as string };
  }
  const bought = await counter.bought(at, zoneId);
  const value = await counter.handedOver(at, bought.purchaseId, bought.code);
  return { at, zone: { id: zoneId }, ...bought, handedOverAt: (value["receipt"] as Json)["handed_over_at"] as string };
}

async function reviewCount(purchaseId: string): Promise<number> {
  const [row] = await kit.sql<{ n: number }[]>`
    SELECT pg_catalog.count(*)::int4 AS n FROM app.review WHERE purchase_id = ${purchaseId}`;
  return row?.n ?? 0;
}

/** The server's time now, as the API's fake clock gives it (the tests move it; the database's own clock doesn't). */
const nowIso = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();

/** Studio hides the review with a reason (slice 8's decision; here by hand). */
async function hide(reviewId: string): Promise<void> {
  await kit.sql`UPDATE app.review SET hidden_at = ${nowIso()}, hidden_reason = 'Propos injurieux' WHERE id = ${reviewId}`;
}

/** Runs `write` in a savepoint and answers its SQLSTATE, or "ok", undoing it either way. */
async function sqlState(tx: TransactionSql, write: (sp: TransactionSql) => Promise<unknown>): Promise<string> {
  try {
    await tx.savepoint(async (sp) => {
      await write(sp);
      await sp`SELECT 1/0`;
    });
    return "ok";
  } catch (error) {
    const code = (error as { code?: string }).code ?? "unknown";
    return code === "22012" ? "ok" : code;
  }
}

beforeAll(async () => {
  await counter.setUp();
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("createReview (B24; spec §14, §20; FQ44; T7, T13, T46, T54)", () => {
  it("reviews a purchase once handed over: five ratings apart, the text, the handover's month; on the purchase after; a repeat with the key answers it, another key STATE_CONFLICT", async () => {
    const { at, awa, purchaseId, code } = await counter.world();
    // Before the handover: STATE_CONFLICT, nothing written, nothing to review.
    expect(codeOf(await review(awa, purchaseId))).toBe("STATE_CONFLICT");
    expect(await reviewCount(purchaseId)).toBe(0);
    expect((await purchase(awa, purchaseId)).json<Json>()).toMatchObject({ state: "ready", reviewable: false });
    const receipt = (await counter.handedOver(at, purchaseId, code))["receipt"] as Json;
    expect((await purchase(awa, purchaseId)).json<Json>()).toMatchObject({ state: "collected", reviewable: true });
    expect((await purchase(awa, purchaseId)).json<Json>()).not.toHaveProperty("review");
    kit.clock.advance(5 * MINUTE_MS);
    const key = randomUUID();
    const first = await review(awa, purchaseId, { ...RATINGS, text: REVIEW_TEXT }, key);
    expect(first.statusCode).toBe(201);
    const mine = first.json<Json>();
    expect(Object.keys(mine).sort()).toEqual([...MY_REVIEW_KEYS].sort());
    // FQ44: the handover's month (Ouagadougou keeps UTC), never a day.
    expect(mine).toMatchObject({ ...RATINGS, text: REVIEW_TEXT, hidden: false });
    expect(mine["purchase_month"]).toBe((receipt["handed_over_at"] as string).slice(0, 7));
    // The same key and body answer the same review; another key, STATE_CONFLICT: one review per purchase.
    const again = await review(awa, purchaseId, { ...RATINGS, text: REVIEW_TEXT }, key);
    expect([again.statusCode, again.json<Json>()]).toEqual([201, mine]);
    expect(codeOf(await review(awa, purchaseId, { ...RATINGS, service: 5 }))).toBe("STATE_CONFLICT");
    // The same key with another body: IDEMPOTENCY_MISMATCH, nothing written.
    expect(codeOf(await review(awa, purchaseId, { ...RATINGS, service: 5 }, key))).toBe("IDEMPOTENCY_MISMATCH");
    expect(await reviewCount(purchaseId)).toBe(1);
    const read = (await purchase(awa, purchaseId)).json<Json>();
    expect(read).toMatchObject({ review: mine, reviewable: false });
    const summary = items(await myPurchases(awa)).find((one) => one["id"] === purchaseId);
    expect(summary).toMatchObject({ reviewable: false });
    // Its event names the review and its branch alone, never the purchase it would tie them to (T46).
    const events = await kit.sql<{ payload: Json }[]>`
      SELECT payload FROM app.outbox_event WHERE event_type = 'review.created' AND aggregate_id = ${idOf(mine)}`;
    expect(events.map((event) => event.payload)).toEqual([{ review_id: idOf(mine), branch_id: at.branchId }]);
  });

  it("is the buyer's alone: anyone else NOT_FOUND as a missing purchase, a guest UNAUTHENTICATED; the key after the policy; a phone number refused; a cancelled purchase STATE_CONFLICT", async () => {
    const { at, awa, purchaseId } = await handed();
    const other = await counter.shopper([]);
    const missing = await review(other, `pur_${randomUUID().replaceAll("-", "")}`);
    for (const who of [other, at.owner]) {
      const answer = await review(who, purchaseId);
      expect(answer.statusCode).toBe(404);
      expect(refusalOf(answer)).toBe(refusalOf(missing));
    }
    expect((await review(undefined, purchaseId)).statusCode).toBe(401);
    expect((await review(other, purchaseId, RATINGS, null)).statusCode).toBe(404);
    const keyless = await review(awa, purchaseId, RATINGS, null);
    expect([keyless.statusCode, keyless.json<Json>()["param"]]).toEqual([422, "Idempotency-Key"]);
    const phoned = await review(awa, purchaseId, { ...RATINGS, text: "Appelez le 70 12 34 56" });
    expect([phoned.statusCode, phoned.json<Json>()["param"]]).toEqual([422, "text"]);
    // A rating outside 1 to 5, or one left out, is refused by the contract.
    expect((await review(awa, purchaseId, { ...RATINGS, service: 6 })).statusCode).toBe(422);
    expect((await review(awa, purchaseId, { price_compliance: 5 })).statusCode).toBe(422);
    expect(await reviewCount(purchaseId)).toBe(0);
    // Without a text, the review is the ratings alone.
    expect(made(await review(awa, purchaseId, RATINGS))).not.toHaveProperty("text");
    // A purchase cancelled before its handover is never reviewed.
    const cancelled = await counter.world();
    made(
      await call(kit, "POST", `/v1/reservations/${idOf(cancelled.reservation)}/cancellation`, cancelled.awa.access, {
        payload: {},
        headers: { ...keyed(randomUUID()), "if-match": '"1"' },
      }),
    );
    expect(codeOf(await review(cancelled.awa, cancelled.purchaseId))).toBe("STATE_CONFLICT");
  });

  it("two reviews of one purchase at once, with two keys, both waiting on its lock: one review, one STATE_CONFLICT", async () => {
    const { awa, purchaseId } = await handed();
    const answers = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.purchase WHERE id = ${purchaseId} FOR UPDATE`,
      () => review(awa, purchaseId),
      () => review(awa, purchaseId),
    );
    expect(answers.map((answer) => [answer.statusCode, codeOf(answer)])).toEqual([
      [201, undefined],
      [409, "STATE_CONFLICT"],
    ]);
    expect(await reviewCount(purchaseId)).toBe(1);
  });

  it("never by someone who works at the shop, at the handover or since (FQ87): not reviewable, STATE_CONFLICT, refused by the database", async () => {
    const { zone, at } = await counter.world();
    const cashier = await counter.choosing(await counter.cashier(at), [zone.id]);
    const reservation = await counter.reserved(cashier, await counter.offered(await counter.published(cashier), at));
    const purchaseId = reservation["purchase_id"] as string;
    const handedOverAt = (
      (await counter.handedOver(at, purchaseId, await counter.codeOf(cashier, reservation)))["receipt"] as Json
    )["handed_over_at"] as string;
    expect((await purchase(cashier, purchaseId)).json<Json>()).toMatchObject({ state: "collected", reviewable: false });
    expect(items(await myPurchases(cashier)).find((one) => one["id"] === purchaseId)).toMatchObject({
      reviewable: false,
    });
    expect(codeOf(await review(cashier, purchaseId))).toBe("STATE_CONFLICT");
    await kit.sql.begin(async (tx) => {
      expect(
        await sqlState(
          tx,
          (sp) =>
            sp`INSERT INTO app.review (id, purchase_id, branch_id, user_id, price_compliance, accuracy, availability,
                                       service, collection, purchase_month, created_at)
               VALUES (${`rev_${randomUUID().replaceAll("-", "")}`}, ${purchaseId}, ${at.branchId}, ${cashier.id},
                       5, 5, 5, 5, 5, ${handedOverAt.slice(0, 7)}, ${nowIso()}::timestamptz)`,
        ),
      ).toBe(REFUSED);
    });
    expect(await reviewCount(purchaseId)).toBe(0);
  });
});

describe("the branch's reviews (spec §20; FQ44, FQ70; T7, T8, T13, T20)", () => {
  it("lists every review of the branch for its owner and a manager, the newest month first, then by id, never by the instant (FQ44), paged; other staff FORBIDDEN; anyone else NOT_FOUND; never the buyer, the purchase or a day", async () => {
    const first = await handed();
    const second = await handed(first.at, first.zone.id);
    const earlier = [
      made(await review(first.awa, first.purchaseId)),
      made(await review(second.awa, second.purchaseId, { ...RATINGS, text: "Très bien" })),
    ];
    // A month later, a third purchase at the branch, handed over and reviewed: first, its month the newest.
    kit.clock.advance(32 * DAY_MS);
    const at = { ...first.at, owner: await counter.again(first.at.owner) };
    made(await counter.recorded(at, { reason: "received", quantity: 1 }));
    const third = await handed(at, first.zone.id);
    const newest = made(await review(third.awa, third.purchaseId));
    expect(newest["purchase_month"]).not.toBe(earlier[0]?.["purchase_month"]);
    // Within a month, by id, descending (ids are random), whichever was written first.
    const expected = [idOf(newest), ...earlier.map(idOf).sort().reverse()];
    const manager = await counter.manager(at);
    for (const who of [at.owner, manager]) {
      const answer = await branchReviews(who, at.branchId);
      expect(answer.statusCode).toBe(200);
      const listed = items(answer);
      expect(listed.map(idOf)).toEqual(expected);
      for (const one of listed) expect(Object.keys(one).sort()).toEqual([...BRANCH_REVIEW_KEYS].sort());
      expect(listed[0]).toMatchObject({ branch: { id: at.branchId }, hidden: false, reported: false });
      // Never the buyer, the purchase, the reservation or the handover's day (FQ44).
      for (const one of [first, second, third]) {
        for (const hidden of [one.awa.id, one.purchaseId, idOf(one.reservation)]) {
          expect(answer.body).not.toContain(hidden);
        }
        expect(JSON.stringify(listed)).not.toContain(one.handedOverAt.slice(0, 10));
      }
    }
    const page = await branchReviews(at.owner, at.branchId, "?limit=2");
    const next = page.json<Json>()["next_cursor"] as string;
    expect(items(page).map(idOf)).toEqual(expected.slice(0, 2));
    const rest = await branchReviews(at.owner, at.branchId, `?limit=2&cursor=${next}`);
    expect(items(rest).map(idOf)).toEqual(expected.slice(2));
    expect(rest.json<Json>()).not.toHaveProperty("next_cursor");
    expect((await branchReviews(at.owner, at.branchId, "?cursor=rev_nothere")).json<Json>()["param"]).toBe("cursor");
    for (const who of [await counter.cashier(at), await counter.clerk(at), await counter.finance(at)]) {
      expect(codeOf(await branchReviews(who, at.branchId))).toBe("FORBIDDEN");
    }
    const elsewhere = await counter.seller((await counter.area()).id, 0);
    const missing = await branchReviews(elsewhere.owner, `bra_${randomUUID().replaceAll("-", "")}`);
    for (const who of [elsewhere.owner, third.awa]) {
      const answer = await branchReviews(who, at.branchId);
      expect([answer.statusCode, refusalOf(answer)]).toEqual([404, refusalOf(missing)]);
    }
    expect((await branchReviews(undefined, at.branchId)).statusCode).toBe(401);
  });

  it("responds once, publicly: the owner's or a manager's; a repeat with the key answers it, a second STATE_CONFLICT; none to a hidden review; a phone number refused; another branch's review NOT_FOUND; other staff FORBIDDEN", async () => {
    const one = await handed();
    const two = await handed(one.at, one.zone.id);
    const at = one.at;
    const reviewed = made(await review(one.awa, one.purchaseId));
    const hiddenOne = made(await review(two.awa, two.purchaseId));
    const manager = await counter.manager(at);
    expect(codeOf(await respond(await counter.cashier(at), at.branchId, idOf(reviewed), "Merci"))).toBe("FORBIDDEN");
    const phoned = await respond(manager, at.branchId, idOf(reviewed), "Appelez le 70 12 34 56");
    expect([phoned.statusCode, phoned.json<Json>()["param"]]).toEqual([422, "text"]);
    const keyless = await respond(manager, at.branchId, idOf(reviewed), "Merci", null);
    expect([keyless.statusCode, keyless.json<Json>()["param"]]).toEqual([422, "Idempotency-Key"]);
    const key = randomUUID();
    const answered = await respond(manager, at.branchId, idOf(reviewed), "Merci pour votre visite", key);
    expect(answered.statusCode).toBe(201);
    const value = answered.json<Json>();
    expect(Object.keys(value).sort()).toEqual([...BRANCH_REVIEW_KEYS, "response"].sort());
    expect(value["response"]).toMatchObject({ text: "Merci pour votre visite" });
    const again = await respond(manager, at.branchId, idOf(reviewed), "Merci pour votre visite", key);
    expect([again.statusCode, again.json<Json>()]).toEqual([201, value]);
    expect(codeOf(await respond(at.owner, at.branchId, idOf(reviewed), "Autre réponse"))).toBe("STATE_CONFLICT");
    // The buyer reads it under the review (B24).
    expect(((await purchase(one.awa, one.purchaseId)).json<Json>()["review"] as Json)["response"]).toEqual(
      value["response"],
    );
    // A review Studio hid takes no response and no report; it stays listed for the branch, hidden, without its
    // text (FQ91), and its author sees so, with their text.
    await hide(idOf(hiddenOne));
    expect(codeOf(await respond(at.owner, at.branchId, idOf(hiddenOne), "Merci"))).toBe("STATE_CONFLICT");
    expect(codeOf(await report(at.owner, at.branchId, idOf(hiddenOne)))).toBe("STATE_CONFLICT");
    const listed = items(await branchReviews(at.owner, at.branchId)).find((item) => idOf(item) === idOf(hiddenOne));
    expect(listed).toMatchObject({ hidden: true });
    expect(listed).not.toHaveProperty("text");
    expect((await purchase(two.awa, two.purchaseId)).json<Json>()["review"]).toMatchObject({
      hidden: true,
      text: REVIEW_TEXT,
    });
    // Another branch's review, or another merchant's staff: as a missing review (T7).
    const elsewhere = await counter.seller((await counter.area()).id, 0);
    const missing = await respond(
      elsewhere.owner,
      elsewhere.branchId,
      `rev_${randomUUID().replaceAll("-", "")}`,
      "Merci",
    );
    const across = await respond(elsewhere.owner, elsewhere.branchId, idOf(reviewed), "Merci");
    expect([across.statusCode, refusalOf(across)]).toEqual([404, refusalOf(missing)]);
    expect((await respond(elsewhere.owner, at.branchId, idOf(reviewed), "Merci")).statusCode).toBe(404);
    const [kept] = await kit.sql<{ n: number }[]>`
      SELECT pg_catalog.count(*)::int4 AS n FROM app.review_response WHERE review_id = ${idOf(reviewed)}`;
    expect(kept?.n).toBe(1);
  });

  it("reports a review to Studio: kept with its reason; reporting again answers the first report; the review stays shown, its author not told", async () => {
    const { at, awa, purchaseId } = await handed();
    const reviewed = made(await review(awa, purchaseId));
    expect(codeOf(await report(await counter.cashier(at), at.branchId, idOf(reviewed)))).toBe("FORBIDDEN");
    const first = await report(at.owner, at.branchId, idOf(reviewed));
    expect(first.statusCode).toBe(201);
    expect(Object.keys(first.json<Json>()).sort()).toEqual(["id", "received_at"]);
    kit.clock.advance(MINUTE_MS);
    const second = await report(await counter.manager(at), at.branchId, idOf(reviewed));
    expect([second.statusCode, second.json<Json>()]).toEqual([201, first.json<Json>()]);
    const rows = await kit.sql<Json[]>`
      SELECT reason, note, decided_at FROM app.review_report WHERE review_id = ${idOf(reviewed)}`;
    expect(rows).toEqual([{ reason: "abusive", note: "Propos insultants", decided_at: null }]);
    expect(items(await branchReviews(at.owner, at.branchId))[0]).toMatchObject({ reported: true, hidden: false });
    expect((await purchase(awa, purchaseId)).json<Json>()["review"]).toMatchObject({ hidden: false });
    expect(JSON.stringify((await purchase(awa, purchaseId)).json<Json>())).not.toContain("reported");
    const elsewhere = await counter.seller((await counter.area()).id, 0);
    expect((await report(elsewhere.owner, at.branchId, idOf(reviewed))).statusCode).toBe(404);
  });
  it("two responses at once, both waiting on the review's purchase: one response, one STATE_CONFLICT; two reports at once: one report, both answered with it", async () => {
    const { at, awa, purchaseId } = await handed();
    const reviewed = made(await review(awa, purchaseId));
    const manager = await counter.manager(at);
    const lock = (tx: TransactionSql) => tx`SELECT 1 FROM app.purchase WHERE id = ${purchaseId} FOR UPDATE`;
    const responses = await counter.inTurn(
      lock,
      () => respond(manager, at.branchId, idOf(reviewed), "Merci pour votre visite"),
      () => respond(at.owner, at.branchId, idOf(reviewed), "Merci beaucoup"),
    );
    expect(responses.map((answer) => [answer.statusCode, codeOf(answer)])).toEqual([
      [201, undefined],
      [409, "STATE_CONFLICT"],
    ]);
    const reports = await counter.inTurn(
      lock,
      () => report(manager, at.branchId, idOf(reviewed)),
      () => report(at.owner, at.branchId, idOf(reviewed)),
    );
    expect(reports.map((answer) => answer.statusCode)).toEqual([201, 201]);
    expect(reports[1].json<Json>()).toEqual(reports[0].json<Json>());
    const [kept] = await kit.sql<{ responses: number; reports: number }[]>`
      SELECT (SELECT pg_catalog.count(*) FROM app.review_response WHERE review_id = ${idOf(reviewed)})::int4 AS responses,
             (SELECT pg_catalog.count(*) FROM app.review_report WHERE review_id = ${idOf(reviewed)})::int4 AS reports`;
    expect(kept).toEqual({ responses: 1, reports: 1 });
  });
});

/** Every reported review Studio's `who` lists with `query`, page after page. */
async function allReviewReports(who: Who, query = ""): Promise<Json[]> {
  const all: Json[] = [];
  let cursor: string | undefined;
  for (;;) {
    const answer = await call(
      kit,
      "GET",
      `/v1/studio/review-reports?limit=100${query}${cursor === undefined ? "" : `&cursor=${cursor}`}`,
      who?.access,
    );
    if (answer.statusCode !== 200) throw new Error(`reviews: Studio's list answered ${answer.body}`);
    const page = answer.json<Json>();
    all.push(...(page["items"] as Json[]));
    cursor = page["next_cursor"] as string | undefined;
    if (cursor === undefined) return all;
  }
}

const reviewReport = (who: Who, reportId: string) =>
  call(kit, "GET", `/v1/studio/review-reports/${reportId}`, who?.access);
const decideReview = (who: Who, reportId: string, payload: Json, key: string | null = randomUUID()) =>
  call(kit, "POST", `/v1/studio/review-reports/${reportId}/decision`, who?.access, {
    payload,
    headers: keyed(key),
  });
const HIDING = { outcome: "hidden", reason: "Propos injurieux envers le vendeur" };

/** A staff account's one grant (each of these shops' staff holds one). */
const grantOf = async (userId: string) =>
  (await kit.sql<{ id: string }[]>`SELECT id FROM app.staff_grant WHERE user_id = ${userId}`)[0]?.id ?? "";

/** The overview's count of reported reviews not decided (S04's tile). */
const waiting = async (who: Who): Promise<number> => {
  const answer = (await call(kit, "GET", "/v1/studio/overview", who?.access)).json<Json>();
  return (answer["queues"] as Json[]).find((one) => one["queue"] === "review_reports")?.["open"] as number;
};

describe("Studio's reported reviews (S04; spec §19, §20; FQ44, FQ71, FQ91; slice 8's part 3)", () => {
  it("lists them for support and admin, open first, by branch: the review, its response and the report, never the buyer or the purchase; finance and an app account FORBIDDEN; a guessed one NOT_FOUND", async () => {
    const { at, awa, purchaseId } = await handed();
    const [admin, support, finance] = [
      await operator(kit, "admin"),
      await operator(kit, "support"),
      await operator(kit, "finance"),
    ];
    const reviewed = made(await review(awa, purchaseId));
    // The review's own instant is kept from Studio: the report comes a minute later.
    kit.clock.advance(MINUTE_MS);
    made(await respond(at.owner, at.branchId, idOf(reviewed), "Merci pour votre visite"));
    const before = await waiting(admin);
    const receipt = made(await report(at.owner, at.branchId, idOf(reviewed)));
    expect(await waiting(admin)).toBe(before + 1);
    for (const who of [admin, support]) {
      const listed = await allReviewReports(who, `&branch_id=${at.branchId}`);
      expect(listed).toEqual([
        {
          id: idOf(receipt),
          state: "open",
          review_id: idOf(reviewed),
          branch: {
            id: at.branchId,
            merchant_id: at.merchantId,
            name: expect.any(String) as unknown,
            zone: expect.any(Object) as unknown,
          },
          ...RATINGS,
          text: REVIEW_TEXT,
          purchase_month: reviewed["purchase_month"],
          response: "Merci pour votre visite",
          hidden: false,
          reason: "abusive",
          note: "Propos insultants",
          received_at: receipt["received_at"],
        },
      ]);
      const one = await reviewReport(who, idOf(receipt));
      expect([one.statusCode, one.json<Json>()]).toEqual([200, listed[0]]);
      for (const leak of [awa.id, purchaseId, awa.phone.slice(-8), String(reviewed["created_at"])]) {
        expect(one.body).not.toContain(leak);
      }
    }
    expect(await allReviewReports(admin, `&branch_id=${at.branchId}&state=decided`)).toEqual([]);
    expect((await allReviewReports(admin, "&state=open")).some((item) => idOf(item) === idOf(receipt))).toBe(true);
    expect((await reviewReport(admin, `rrp_${randomUUID().replaceAll("-", "")}`)).statusCode).toBe(404);
    for (const who of [finance, awa]) {
      for (const answer of [
        await call(kit, "GET", "/v1/studio/review-reports", who.access),
        await reviewReport(who, idOf(receipt)),
      ]) {
        expect([answer.statusCode, codeOf(answer)]).toEqual([403, "FORBIDDEN"]);
      }
    }
  });

  it("pages the queue from where each page left it: a report decided between two pages leaves the open ones after it in place; a cursor that isn't one INVALID_REQUEST", async () => {
    const { at, awa, purchaseId, zone } = await handed();
    const admin = await operator(kit, "admin");
    const first = made(await report(at.owner, at.branchId, idOf(made(await review(awa, purchaseId)))));
    kit.clock.advance(MINUTE_MS);
    const two = await handed(at, zone.id);
    const second = made(await report(at.owner, at.branchId, idOf(made(await review(two.awa, two.purchaseId)))));
    const page = async (query: string) => {
      const answer = await call(
        kit,
        "GET",
        `/v1/studio/review-reports?branch_id=${at.branchId}&limit=1${query}`,
        admin.access,
      );
      expect(answer.statusCode, answer.body).toBe(200);
      const read = answer.json<Json>();
      return { ids: (read["items"] as Json[]).map(idOf), cursor: read["next_cursor"] as string | undefined };
    };
    // Studio reads the open ones a page at a time and decides the one it just read: the next page goes on.
    const one = await page("&state=open");
    expect(one.ids).toEqual([idOf(first)]);
    made(await decideReview(admin, idOf(first), { outcome: "kept", reason: "Avis argumenté" }));
    const next = await page(`&state=open&cursor=${one.cursor ?? ""}`);
    expect([next.ids, next.cursor]).toEqual([[idOf(second)], undefined]);
    // Unfiltered: the open one, then the decided one, each page after the last.
    const open = await page("");
    expect(open.ids).toEqual([idOf(second)]);
    const decided = await page(`&cursor=${open.cursor ?? ""}`);
    expect([decided.ids, decided.cursor]).toEqual([[idOf(first)], undefined]);
    for (const cursor of [idOf(second), `o.rrp_${randomUUID().replaceAll("-", "")}`, `x.${idOf(second)}`]) {
      const refused = await call(kit, "GET", `/v1/studio/review-reports?cursor=${cursor}`, admin.access);
      expect([refused.statusCode, refused.json<Json>()["param"]]).toEqual([422, "cursor"]);
    }
  });

  it("hides a review for an admin: hidden with the reason, its branch reads it without its text (FQ91), its response's retry and receipt too, its author with it; reported or decided again STATE_CONFLICT; support FORBIDDEN", async () => {
    const { at, awa, purchaseId } = await handed();
    const [admin, support] = [await operator(kit, "admin"), await operator(kit, "support")];
    const reviewed = made(await review(awa, purchaseId));
    const responseKey = randomUUID();
    const responded = made(
      await respond(at.owner, at.branchId, idOf(reviewed), "Merci pour votre visite", responseKey),
    );
    expect(responded).toMatchObject({ text: REVIEW_TEXT, hidden: false });
    const receipt = made(await report(at.owner, at.branchId, idOf(reviewed)));
    expect(codeOf(await decideReview(support, idOf(receipt), HIDING))).toBe("FORBIDDEN");
    expect((await decideReview(admin, idOf(receipt), HIDING, null)).json<Json>()).toMatchObject({
      code: "INVALID_REQUEST",
      param: "Idempotency-Key",
    });
    expect((await decideReview(admin, `rrp_${randomUUID().replaceAll("-", "")}`, HIDING)).statusCode).toBe(404);
    kit.clock.advance(MINUTE_MS);
    const key = randomUUID();
    const decided = await decideReview(admin, idOf(receipt), HIDING, key);
    expect(decided.statusCode).toBe(201);
    const value = decided.json<Json>();
    expect(value).toMatchObject({
      id: idOf(receipt),
      state: "decided",
      hidden: true,
      text: REVIEW_TEXT,
      decision: { outcome: "hidden", reason: HIDING.reason, by: { user_id: admin.id }, decided_at: nowIso() },
    });
    expect((await decideReview(admin, idOf(receipt), HIDING, key)).json<Json>()).toEqual(value);
    expect(codeOf(await decideReview(admin, idOf(receipt), { ...HIDING, outcome: "kept" }))).toBe("STATE_CONFLICT");
    const [row] = await kit.sql<{ hidden_at: Date; hidden_reason: string }[]>`
      SELECT hidden_at, hidden_reason FROM app.review WHERE id = ${idOf(reviewed)}`;
    expect([row?.hidden_at.toISOString(), row?.hidden_reason]).toEqual([nowIso(), HIDING.reason]);
    // Its branch reads it hidden, without its text; its author with it; nothing left to report.
    const listed = items(await branchReviews(at.owner, at.branchId)).find((item) => idOf(item) === idOf(reviewed));
    expect(listed).toMatchObject({ hidden: true, reported: false });
    expect(listed).not.toHaveProperty("text");
    // The response's retry answers it as the branch reads it now; its receipt keeps no copy of the text.
    const retried = made(await respond(at.owner, at.branchId, idOf(reviewed), "Merci pour votre visite", responseKey));
    const withoutText = Object.fromEntries(Object.entries(responded).filter(([name]) => name !== "text"));
    expect(retried).toEqual({ ...withoutText, hidden: true });
    const [stored] = await kit.sql<{ answer: string }[]>`
      SELECT answer FROM app.idempotency_record
      WHERE caller_id = ${at.owner.id} AND operation_id = 'respondToReview' AND idempotency_key = ${responseKey}::uuid`;
    expect(stored?.answer).not.toContain(REVIEW_TEXT);
    expect(JSON.parse(stored?.answer ?? "{}")).toEqual({ ...withoutText, hidden: true });
    expect((await purchase(awa, purchaseId)).json<Json>()["review"]).toMatchObject({ hidden: true, text: REVIEW_TEXT });
    expect(codeOf(await report(at.owner, at.branchId, idOf(reviewed)))).toBe("STATE_CONFLICT");
    // Its event, ids only; the audit row with the reason.
    expect(
      await kit.sql`SELECT event_type, payload FROM app.outbox_event
                    WHERE aggregate_id = ${idOf(reviewed)} AND event_type = 'review.hidden'`,
    ).toEqual([{ event_type: "review.hidden", payload: { review_id: idOf(reviewed), branch_id: at.branchId } }]);
    expect(
      await kit.sql`SELECT actor_id, action, target_type, reason FROM app.audit_event WHERE target_id = ${idOf(receipt)}`,
    ).toEqual([
      { actor_id: admin.id, action: "review_report.hide", target_type: "review_report", reason: HIDING.reason },
    ]);
  });

  it("keeps a review for an admin: the review shown, nothing else written; the branch may report it again", async () => {
    const { at, awa, purchaseId } = await handed();
    const admin = await operator(kit, "admin");
    const reviewed = made(await review(awa, purchaseId));
    const first = made(await report(at.owner, at.branchId, idOf(reviewed)));
    const kept = made(await decideReview(admin, idOf(first), { outcome: "kept", reason: "Avis argumenté" }));
    expect(kept).toMatchObject({ state: "decided", hidden: false, decision: { outcome: "kept" } });
    expect(items(await branchReviews(at.owner, at.branchId))[0]).toMatchObject({
      hidden: false,
      reported: false,
      text: REVIEW_TEXT,
    });
    expect(
      await kit.sql`SELECT 1 FROM app.outbox_event WHERE aggregate_id = ${idOf(reviewed)} AND event_type = 'review.hidden'`,
    ).toHaveLength(0);
    kit.clock.advance(MINUTE_MS);
    const second = made(await report(at.owner, at.branchId, idOf(reviewed)));
    expect(idOf(second)).not.toBe(idOf(first));
    expect(
      (await allReviewReports(admin, `&branch_id=${at.branchId}`)).map((item) => [idOf(item), item["state"]]),
    ).toEqual([
      [idOf(second), "open"],
      [idOf(first), "decided"],
    ]);
  });

  it("a decision and the branch's report, or two decisions, wait on the review's purchase: the one after STATE_CONFLICT (T24)", async () => {
    const { at, awa, purchaseId, zone } = await handed();
    const admin = await operator(kit, "admin");
    const reviewed = made(await review(awa, purchaseId));
    const receipt = made(await report(at.owner, at.branchId, idOf(reviewed)));
    const lock = (tx: TransactionSql) => tx`SELECT 1 FROM app.purchase WHERE id = ${purchaseId} FOR UPDATE`;
    const [hiding, again] = await counter.inTurn(
      lock,
      () => decideReview(admin, idOf(receipt), HIDING),
      () => report(at.owner, at.branchId, idOf(reviewed)),
    );
    expect([hiding.statusCode, codeOf(again)]).toEqual([201, "STATE_CONFLICT"]);
    const two = await handed(at, zone.id);
    const other = made(await review(two.awa, two.purchaseId));
    const second = made(await report(at.owner, at.branchId, idOf(other)));
    const both = await counter.inTurn(
      (tx) => tx`SELECT 1 FROM app.purchase WHERE id = ${two.purchaseId} FOR UPDATE`,
      () => decideReview(admin, idOf(second), { outcome: "kept", reason: "Avis argumenté" }),
      () => decideReview(admin, idOf(second), HIDING),
    );
    expect(both.map((answer) => [answer.statusCode, codeOf(answer)])).toEqual([
      [201, undefined],
      [409, "STATE_CONFLICT"],
    ]);
    expect(await kit.sql`SELECT hidden_at FROM app.review WHERE id = ${idOf(other)}`).toEqual([{ hidden_at: null }]);
  });
});

describe("the database keeps the reviews (db/migrations/0030)", () => {
  it("takes a review only of its buyer's purchase handed over, with the handover's month; keeps it as written but for Studio's one hiding; responses and reports by the branch's owner or a manager", async () => {
    const { at, awa, purchaseId, handedOverAt } = await handed();
    // A purchase of another shop, not handed over.
    const { at: shop, ...ready } = await counter.world();
    const reviewed = made(await review(awa, purchaseId));
    const cashier = await counter.cashier(at);
    const manager = await counter.manager(at);
    const month = handedOverAt.slice(0, 7);
    await kit.sql.begin(async (tx) => {
      const insert = (
        sp: TransactionSql,
        over: { purchase?: string; user?: string; month?: string; branch?: string; created?: string },
      ) =>
        sp`INSERT INTO app.review (id, purchase_id, branch_id, user_id, price_compliance, accuracy, availability,
                                   service, collection, purchase_month, created_at)
           VALUES (${`rev_${randomUUID().replaceAll("-", "")}`}, ${over.purchase ?? purchaseId}, ${over.branch ?? at.branchId},
                   ${over.user ?? awa.id}, 5, 5, 5, 5, 5, ${over.month ?? month},
                   ${over.created ?? nowIso()}::timestamptz)`;
      // One per purchase; a purchase not handed over; and, on the purchase handed over, each check alone, the
      // trigger answering before the unique index: another buyer, another branch, another month, a time
      // before the handover.
      expect(await sqlState(tx, (sp) => insert(sp, {}))).toBe("23505");
      expect(
        await sqlState(tx, (sp) =>
          insert(sp, { purchase: ready.purchaseId, user: ready.awa.id, branch: shop.branchId }),
        ),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => insert(sp, { user: ready.awa.id }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => insert(sp, { branch: shop.branchId }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => insert(sp, { month: "2001-01" }))).toBe(REFUSED);
      const before = new Date(Date.parse(handedOverAt) - MINUTE_MS).toISOString();
      expect(await sqlState(tx, (sp) => insert(sp, { created: before }))).toBe(REFUSED);
      // Kept as written: no change, no removal, no truncation; Studio hides it once, never shows it again.
      expect(await sqlState(tx, (sp) => sp`UPDATE app.review SET service = 1 WHERE id = ${idOf(reviewed)}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.review WHERE id = ${idOf(reviewed)}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.review CASCADE`)).toBe(REFUSED);
      expect(
        await sqlState(tx, async (sp) => {
          await sp`UPDATE app.review SET hidden_at = ${nowIso()}::timestamptz, hidden_reason = 'Injurieux' WHERE id = ${idOf(reviewed)}`;
          await sp`UPDATE app.review SET hidden_at = NULL, hidden_reason = NULL WHERE id = ${idOf(reviewed)}`;
        }),
      ).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) =>
            sp`UPDATE app.review SET hidden_at = ${nowIso()}::timestamptz, hidden_reason = 'Injurieux' WHERE id = ${idOf(reviewed)}`,
        ),
      ).toBe("ok");
      // A response or a report by a cashier's grant, or at another branch: refused.
      const respondAs = (sp: TransactionSql, userId: string, grantId: string, branchId = at.branchId) =>
        sp`INSERT INTO app.review_response (id, review_id, branch_id, user_id, grant_id, text, created_at)
           VALUES (${`rsp_${randomUUID().replaceAll("-", "")}`}, ${idOf(reviewed)}, ${branchId}, ${userId}, ${grantId},
                   'Merci', ${nowIso()}::timestamptz)`;
      const reportAs = (sp: TransactionSql, userId: string, grantId: string) =>
        sp`INSERT INTO app.review_report (id, review_id, branch_id, user_id, grant_id, reason, created_at)
           VALUES (${`rrp_${randomUUID().replaceAll("-", "")}`}, ${idOf(reviewed)}, ${at.branchId}, ${userId}, ${grantId},
                   'spam', ${nowIso()}::timestamptz)`;
      const ownerGrant = await grantOf(at.owner.id);
      expect(await sqlState(tx, (sp) => respondAs(sp, cashier.id, "x"))).toBe(REFUSED);
      expect(await sqlState(tx, async (sp) => respondAs(sp, cashier.id, await grantOf(cashier.id)))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => reportAs(sp, at.owner.id, ownerGrant))).toBe("ok");
      expect(await sqlState(tx, async (sp) => reportAs(sp, cashier.id, await grantOf(cashier.id)))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => respondAs(sp, at.owner.id, ownerGrant, shop.branchId))).toBe(REFUSED);
      // A manager's grant while current; once revoked, refused, the revocation alone taken.
      const managerGrant = await grantOf(manager.id);
      const revoke = (sp: TransactionSql) =>
        sp`UPDATE app.staff_grant SET revoked_at = ${nowIso()}::timestamptz WHERE id = ${managerGrant}`;
      expect(await sqlState(tx, (sp) => respondAs(sp, manager.id, managerGrant))).toBe("ok");
      expect(await sqlState(tx, revoke)).toBe("ok");
      expect(
        await sqlState(tx, async (sp) => {
          await revoke(sp);
          await respondAs(sp, manager.id, managerGrant);
        }),
      ).toBe(REFUSED);
      // A hidden review takes no response, even its owner's.
      expect(
        await sqlState(tx, async (sp) => {
          await sp`UPDATE app.review SET hidden_at = ${nowIso()}::timestamptz, hidden_reason = 'Injurieux' WHERE id = ${idOf(reviewed)}`;
          await respondAs(sp, at.owner.id, ownerGrant);
        }),
      ).toBe(REFUSED);
    });
    // A response and a report kept: never changed, removed or truncated; a report decided once, whole (0034).
    made(await respond(at.owner, at.branchId, idOf(reviewed), "Merci"));
    made(await report(at.owner, at.branchId, idOf(reviewed)));
    const decider = await operator(kit, "admin");
    await kit.sql.begin(async (tx) => {
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.review_response SET text = 'Autre' WHERE review_id = ${idOf(reviewed)}`,
        ),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.review_response WHERE review_id = ${idOf(reviewed)}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.review_response`)).toBe(REFUSED);
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.review_report SET reason = 'spam' WHERE review_id = ${idOf(reviewed)}`,
        ),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.review_report WHERE review_id = ${idOf(reviewed)}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.review_report`)).toBe(REFUSED);
      expect(
        await sqlState(tx, async (sp) => {
          await sp`UPDATE app.review_report
                   SET decided_at = ${nowIso()}::timestamptz, outcome = 'kept', decision_reason = 'Rien à redire',
                       decided_by = ${decider.id}
                   WHERE review_id = ${idOf(reviewed)}`;
          await sp`UPDATE app.review_report SET decided_at = NULL WHERE review_id = ${idOf(reviewed)}`;
        }),
      ).toBe(REFUSED);
    });
  });
  it("decides a report once, whole, agreeing with its review: hidden by the decision, or shown; a hidden review takes no report (0034)", async () => {
    const { at, awa, purchaseId } = await handed();
    const admin = await operator(kit, "admin");
    const reviewed = made(await review(awa, purchaseId));
    made(await report(at.owner, at.branchId, idOf(reviewed)));
    const ownerGrant = await grantOf(at.owner.id);
    await kit.sql.begin(async (tx) => {
      const decide =
        (at2: string, outcome: string | null, reason: string | null = "Injurieux", by: string | null = admin.id) =>
        (sp: TransactionSql) =>
          sp`UPDATE app.review_report
             SET decided_at = ${at2}::timestamptz, outcome = ${outcome}, decision_reason = ${reason}, decided_by = ${by}
             WHERE review_id = ${idOf(reviewed)}`;
      const hide =
        (at2: string, reason = "Injurieux") =>
        (sp: TransactionSql) =>
          sp`UPDATE app.review SET hidden_at = ${at2}::timestamptz, hidden_reason = ${reason} WHERE id = ${idOf(reviewed)}`;
      const now = nowIso();
      const later = new Date(Date.parse(now) + MINUTE_MS).toISOString();
      // Whole, a known outcome, a trimmed reason, an operator who's there.
      expect(await sqlState(tx, decide(now, null))).toBe("23514");
      expect(await sqlState(tx, decide(now, "kept", null))).toBe("23514");
      expect(await sqlState(tx, decide(now, "removed"))).toBe("23514");
      expect(await sqlState(tx, decide(now, "kept", "Injurieux", `usr_${randomUUID().replaceAll("-", "")}`))).toBe(
        "23503",
      );
      // Kept only while shown; hidden only with the review hidden at that instant, with that reason.
      expect(await sqlState(tx, decide(now, "hidden"))).toBe(REFUSED);
      for (const [hiddenAt, reason, at2, outcome] of [
        [now, "Injurieux", now, "kept"],
        [now, "Injurieux", later, "hidden"],
        [now, "Autre motif", now, "hidden"],
      ] as const) {
        expect(
          await sqlState(tx, async (sp) => {
            await hide(hiddenAt, reason)(sp);
            await decide(at2, outcome)(sp);
          }),
        ).toBe(REFUSED);
      }
      expect(
        await sqlState(tx, async (sp) => {
          await hide(now)(sp);
          await decide(now, "hidden")(sp);
        }),
      ).toBe("ok");
      expect(await sqlState(tx, decide(now, "kept"))).toBe("ok");
      // A hidden review takes no report, even its owner's; shown, the same report is taken.
      const reportAgain = (sp: TransactionSql) =>
        sp`INSERT INTO app.review_report (id, review_id, branch_id, user_id, grant_id, reason, created_at)
           VALUES (${`rrp_${randomUUID().replaceAll("-", "")}`}, ${idOf(reviewed)}, ${at.branchId},
                   ${at.owner.id}, ${ownerGrant}, 'spam', ${later}::timestamptz)`;
      expect(
        await sqlState(tx, async (sp) => {
          await decide(now, "kept")(sp);
          await reportAgain(sp);
        }),
      ).toBe("ok");
      expect(
        await sqlState(tx, async (sp) => {
          await decide(now, "kept")(sp);
          await hide(later)(sp);
          await reportAgain(sp);
        }),
      ).toBe(REFUSED);
    });
  });
});
