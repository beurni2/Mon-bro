// A branch's public storefront and its reviews (slice 7's first part, docs/plans/stage-2-storefront.md
// section 4; spec §18, §20, §21; W03, B31; FQ19, FQ42, FQ44, FQ88; T1, T7, T9, T16): the same
// PublicStorefront as the owner's preview, for anyone, signed in or not, once the merchant is published
// with the branch; missing until then, the same as an id nobody holds; its standing and the merchant's other branches; the branch's
// visible reviews, the newest month first, with the branch's responses and their summary, never a review
// Studio hid, never the buyer, the purchase, its price or a day.
import { randomUUID } from "node:crypto";
import type { LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { call, operator, Places } from "../geography/places.ts";
import { makeKit, type Json } from "../identity/kit.ts";
import { addBranch, patchBranch, plantUpload, verify } from "../pro/shops.ts";
import { Counter, idOf, items, keyed, made, refusalOf, type Seller, type Who } from "./counter.ts";

const kit = makeKit();
const places = new Places(kit);
const counter = new Counter(kit, places);
const DAY_MS = 86_400_000;

const VIEW_KEYS = ["storefront", "other_branches", "prices", "price_count", "server_time"];
const LINK_KEYS = ["public_id", "name", "zone", "standing"];
const REVIEW_KEYS = [
  "id",
  "price_compliance",
  "accuracy",
  "availability",
  "service",
  "collection",
  "text",
  "purchase_month",
];
const FEATURES = ["requests", "daily_prices", "buying_plans", "offer_plans", "paid_joins"];

const publicOf = (who: Who, publicId: string) => call(kit, "GET", `/v1/storefronts/${publicId}`, who?.access);
const reviewsOf = (who: Who, publicId: string, query = "") =>
  call(kit, "GET", `/v1/storefronts/${publicId}/reviews${query}`, who?.access);
const preview = (who: Who, branchId: string) =>
  call(kit, "GET", `/v1/branches/${branchId}/storefront-preview`, who?.access);
const review = (who: Who, purchaseId: string, ratings: Json, text?: string) =>
  call(kit, "POST", `/v1/purchases/${purchaseId}/review`, who?.access, {
    payload: { ...ratings, ...(text === undefined ? {} : { text }) },
    headers: keyed(randomUUID()),
  });
const codeOf = (answer: LightMyRequestResponse) => answer.json<Json>()["code"];
/** An answer's body without its server time, to compare two reads. */
const timeless = (answer: LightMyRequestResponse) => {
  const body = answer.json<Json>();
  return Object.fromEntries(Object.entries(body).filter(([key]) => key !== "server_time"));
};

/** The server's time now, as the API's fake clock gives it. */
const nowIso = () => new Date(Number(kit.clock.peek().epochMicroseconds / 1000n)).toISOString();

async function publicIdOf(branchId: string): Promise<string> {
  const [row] = await kit.sql<{ public_id: string }[]>`SELECT public_id FROM app.branch WHERE id = ${branchId}`;
  if (row === undefined) throw new Error("storefront: no such branch");
  return row.public_id;
}

/** Studio's decision on the merchant's verification recorded now, as `decideVerification` records it. */
async function decidedNow(merchantId: string): Promise<void> {
  await kit.sql`UPDATE app.verification SET decided_at = ${nowIso()} WHERE merchant_id = ${merchantId}`;
}

/** Every feature switched off at the branch from Studio (S14): the branch suspended (db/migrations/0013). */
async function suspend(branchId: string): Promise<void> {
  const admin = await operator(kit, "admin");
  for (const key of FEATURES) {
    const asked = await call(kit, "POST", "/v1/studio/feature-switch-previews", admin.access, {
      payload: { key, scope: "branch", scope_id: branchId, enabled: false },
    });
    if (asked.statusCode !== 200) throw new Error(`storefront: the switch's preview answered ${asked.body}`);
    made(
      await call(kit, "POST", "/v1/studio/feature-switch-changes", admin.access, {
        payload: { preview_id: asked.json<Json>()["preview_id"], reason: "Pilote" },
        headers: keyed(randomUUID()),
      }),
    );
  }
}

/** A purchase at `at`, handed over, and its buyer. */
async function handed(at: Seller, zoneId: string) {
  const bought = await counter.bought(at, zoneId);
  await counter.handedOver(at, bought.purchaseId, bought.code);
  return bought;
}

beforeAll(async () => {
  await counter.setUp();
});
afterAll(async () => {
  await places.remove();
  await kit.close();
});

describe("a public storefront (W03, B31; spec §18; T7, T9, T16)", () => {
  it("reads the same for anyone, signed in or not: the owner's preview's storefront, its photos left out until their public copies exist (FQ19), and the server's time", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const photo = await plantUpload(kit, at.merchantId, at.owner.id, "branch_photo");
    expect((await patchBranch(kit, at.owner.access, at.branchId, { photo_upload_ids: [photo] })).statusCode).toBe(200);
    const shown = (await preview(at.owner, at.branchId)).json<Json>();
    expect(shown["published"]).toBe(true);
    const storefront = shown["storefront"] as Json;
    expect((storefront["photos"] as Json[]).length).toBe(1);
    const publicId = storefront["public_id"] as string;

    const guest = await publicOf(undefined, publicId);
    expect(guest.statusCode).toBe(200);
    const view = guest.json<Json>();
    expect(Object.keys(view).sort()).toEqual([...VIEW_KEYS].sort());
    expect(view["storefront"]).toEqual({ ...storefront, photos: [] });
    expect(view["other_branches"]).toEqual([]);
    expect(view["server_time"]).toBe(nowIso());
    // No photo's id or private URL, no member of staff, no merchant's or branch's own id (T16).
    for (const hidden of [photo, at.merchantId, at.branchId, at.owner.id, at.owner.phone, "monbro-private"]) {
      expect(guest.body).not.toContain(hidden);
    }
    const awa = await counter.shopper([zone.id]);
    const competitor = await counter.seller(zone.id, 0);
    for (const who of [awa, at.owner, competitor.owner, await operator(kit, "admin")]) {
      const answer = await publicOf(who, publicId);
      expect(answer.statusCode).toBe(200);
      expect(timeless(answer)).toEqual(timeless(guest));
    }
  });

  it("is missing to everyone, its own staff included, until its merchant is published, the same as an id nobody holds (T7, T16)", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const publicId = await publicIdOf(at.branchId);
    const nobodys = `bq_${randomUUID().replaceAll("-", "")}`;
    for (const status of ["draft", "submitted", "needs_information", "rejected"]) {
      await verify(kit, at.merchantId, status);
      for (const read of [publicOf, reviewsOf]) {
        const missing = await read(undefined, nobodys);
        expect(missing.statusCode).toBe(404);
        for (const who of [undefined, at.owner, await counter.manager(at)]) {
          const answer = await read(who, publicId);
          expect([answer.statusCode, refusalOf(answer)], status).toEqual([404, refusalOf(missing)]);
        }
      }
    }
    // A cursor is judged after the storefront: an unpublished one's reviews stay missing (T7).
    expect((await reviewsOf(undefined, publicId, "?cursor=rev_x")).statusCode).toBe(404);
    // The preview still shows the owner what it will read once approved.
    expect((await preview(at.owner, at.branchId)).json<Json>()["published"]).toBe(false);
    await verify(kit, at.merchantId, "restricted", ["confirm_daily_prices"]);
    expect((await publicOf(undefined, publicId)).statusCode).toBe(200);

    // A branch added once Studio has decided stays off the public page until Studio has seen it (FQ88's
    // default): missing alike, left out of the other branches, its preview not published.
    await decidedNow(at.merchantId);
    kit.clock.advance(1000);
    const added = await addBranch(kit, at, zone.id, "Annexe Awa");
    const addedId = await publicIdOf(added);
    for (const read of [publicOf, reviewsOf]) {
      const missing = await read(undefined, nobodys);
      for (const who of [undefined, at.owner]) {
        const answer = await read(who, addedId);
        expect([answer.statusCode, refusalOf(answer)]).toEqual([404, refusalOf(missing)]);
      }
    }
    expect((await publicOf(undefined, publicId)).json<Json>()["other_branches"]).toEqual([]);
    expect((await preview(at.owner, added)).json<Json>()["published"]).toBe(false);
  });

  it("reads its standing (FQ42) and the merchant's other branches, each by its public id, name, zone and standing alone; a suspended branch closed, still published", async () => {
    const zone = await counter.area();
    const other = await counter.area();
    const at = await counter.seller(zone.id, 0);
    const second = await addBranch(kit, at, other.id, "Maison Awa Pissy");
    // Studio decided once both branches were there (FQ88).
    await decidedNow(at.merchantId);
    const [firstId, secondId] = [await publicIdOf(at.branchId), await publicIdOf(second)];
    const first = (await publicOf(undefined, firstId)).json<Json>();
    expect((first["storefront"] as Json)["standing"]).toBe("verified");
    const links = first["other_branches"] as Json[];
    expect(links).toEqual([
      { public_id: secondId, name: "Maison Awa Pissy", zone: { id: other.id, name: other.name }, standing: "verified" },
    ]);
    for (const link of links) expect(Object.keys(link).sort()).toEqual([...LINK_KEYS].sort());
    const back = (await publicOf(undefined, secondId)).json<Json>();
    expect((back["other_branches"] as Json[]).map((link) => link["public_id"])).toEqual([firstId]);

    await verify(kit, at.merchantId, "restricted", ["confirm_daily_prices"]);
    expect(((await publicOf(undefined, firstId)).json<Json>()["storefront"] as Json)["standing"]).toBe("restricted");
    await suspend(second);
    const closed = (await publicOf(undefined, secondId)).json<Json>();
    expect((closed["storefront"] as Json)["standing"]).toBe("closed");
    const again = (await publicOf(undefined, firstId)).json<Json>();
    expect((again["storefront"] as Json)["standing"]).toBe("restricted");
    expect((again["other_branches"] as Json[])[0]?.["standing"]).toBe("closed");
  });
});

describe("a storefront's reviews (spec §20; FQ44; T9)", () => {
  it("lists the visible reviews, the newest month first, then by id, with the branch's response and their summary to one decimal; never a review Studio hid, the buyer, the purchase, its price or a day", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 5);
    const publicId = await publicIdOf(at.branchId);
    const empty = await reviewsOf(undefined, publicId);
    expect(empty.statusCode).toBe(200);
    expect(empty.json<Json>()).toEqual({ summary: { reviews: 0 }, items: [] });

    const one = await handed(at, zone.id);
    const two = await handed(at, zone.id);
    const hiddenOne = await handed(at, zone.id);
    const ratings = (value: number) => ({
      price_compliance: value,
      accuracy: value,
      availability: value,
      service: value,
      collection: value,
    });
    const first = made(await review(one.awa, one.purchaseId, ratings(5), "Écran conforme."));
    const second = made(await review(two.awa, two.purchaseId, { ...ratings(4), collection: 2 }));
    const hidden = made(await review(hiddenOne.awa, hiddenOne.purchaseId, ratings(1), "Nul."));
    await kit.sql`UPDATE app.review SET hidden_at = ${nowIso()}, hidden_reason = 'Propos injurieux' WHERE id = ${idOf(hidden)}`;
    made(
      await call(kit, "POST", `/v1/branches/${at.branchId}/reviews/${idOf(first)}/response`, at.owner.access, {
        payload: { text: "Merci, à bientôt." },
        headers: keyed(randomUUID()),
      }),
    );
    // A month later, two more, read first.
    kit.clock.advance(32 * DAY_MS);
    const later = { ...at, owner: await counter.again(at.owner) };
    const three = await handed(later, zone.id);
    const four = await handed(later, zone.id);
    const newest = made(await review(three.awa, three.purchaseId, ratings(4)));
    const fourth = made(await review(four.awa, four.purchaseId, ratings(4)));
    const byId = (...reviews: Json[]) => reviews.map(idOf).sort().reverse();
    const expected = [...byId(newest, fourth), ...byId(first, second)];

    const answer = await reviewsOf(undefined, publicId);
    expect(answer.statusCode).toBe(200);
    const page = answer.json<Json>();
    expect(Object.keys(page).sort()).toEqual(["items", "summary"]);
    // (5 + 4 + 4 + 4) / 4 = 4.25, rounded half away from zero to 4.3 (to even, it would read 4.2);
    // collection (5 + 2 + 4 + 4) / 4 = 3.75, 3.8; the hidden review's 1s never counted.
    expect(page["summary"]).toEqual({
      reviews: 4,
      price_compliance: 4.3,
      accuracy: 4.3,
      availability: 4.3,
      service: 4.3,
      collection: 3.8,
    });
    const listed = items(answer);
    expect(listed.map(idOf)).toEqual(expected);
    for (const shown of listed) {
      const keys = REVIEW_KEYS.filter((key) => key !== "text" || "text" in shown);
      expect(Object.keys(shown).sort()).toEqual(("response" in shown ? [...keys, "response"] : keys).sort());
    }
    const answered = listed.find((shown) => idOf(shown) === idOf(first));
    expect(answered).toMatchObject({ text: "Écran conforme.", response: { text: "Merci, à bientôt." } });
    expect(answered?.["purchase_month"]).toMatch(/^\d{4}-\d{2}$/u);
    for (const bought of [one, two, hiddenOne, three, four]) {
      for (const secret of [bought.awa.id, bought.awa.phone, bought.purchaseId, idOf(bought.reservation)]) {
        expect(answer.body).not.toContain(secret);
      }
    }
    for (const secret of [idOf(hidden), "Nul.", "Propos injurieux", "hidden", "reported", "created_at", "150000"]) {
      expect(answer.body).not.toContain(secret);
    }
    // Anyone reads the same.
    for (const who of [one.awa, at.owner, await operator(kit, "support")]) {
      expect((await reviewsOf(who, publicId)).json<Json>()).toEqual(page);
    }

    // Paged by a review of the branch's; a hidden one keeps its place; anything else INVALID_REQUEST.
    const head = await reviewsOf(undefined, publicId, "?limit=2");
    expect(items(head).map(idOf)).toEqual(expected.slice(0, 2));
    const next = head.json<Json>()["next_cursor"] as string;
    const rest = await reviewsOf(undefined, publicId, `?limit=2&cursor=${next}`);
    expect(items(rest).map(idOf)).toEqual(expected.slice(2));
    expect(rest.json<Json>()).not.toHaveProperty("next_cursor");
    expect(rest.json<Json>()["summary"]).toEqual(page["summary"]);
    // After the hidden review: the visible ones below it in the list's order, in its month by id (code
    // points), never the hidden one itself.
    const afterHidden = await reviewsOf(undefined, publicId, `?cursor=${idOf(hidden)}`);
    expect(afterHidden.statusCode).toBe(200);
    expect(items(afterHidden).map(idOf)).toEqual(byId(first, second).filter((id) => id < idOf(hidden)));
    for (const cursor of ["rev_nothere", "a.b", idOf(made(await review(...(await reviewElsewhere()))))]) {
      const refused = await reviewsOf(undefined, publicId, `?cursor=${cursor}`);
      expect([refused.statusCode, codeOf(refused), refused.json<Json>()["param"]]).toEqual([
        422,
        "INVALID_REQUEST",
        "cursor",
      ]);
    }
  });
});

describe("an average close to 5 (spec §20)", () => {
  it("reads 4.9 when one review gave less, and 5 only when every review gave 5", async () => {
    const zone = await counter.area();
    const at = await counter.seller(zone.id, 20);
    // Nineteen fives and a four average 4.95, which one decimal alone would round up to 5.
    const bought = [];
    for (let n = 0; n < 20; n += 1) bought.push(await handed(at, zone.id));
    for (const [n, { awa, purchaseId }] of bought.entries()) {
      const service = n === 0 ? 4 : 5;
      const ratings = { price_compliance: 5, accuracy: 5, availability: 5, service, collection: 5 };
      made(await review(awa, purchaseId, ratings));
    }
    const answer = await reviewsOf(undefined, await publicIdOf(at.branchId), "?limit=1");
    expect(answer.json<Json>()["summary"]).toEqual({
      reviews: 20,
      price_compliance: 5,
      accuracy: 5,
      availability: 5,
      service: 4.9,
      collection: 5,
    });
  });
});

/** A review of a purchase at another shop: its id is no cursor of this storefront's. */
async function reviewElsewhere(): Promise<[Who, string, Json]> {
  const zone = await counter.area();
  const elsewhere = await counter.seller(zone.id, 1);
  const bought = await handed(elsewhere, zone.id);
  return [
    bought.awa,
    bought.purchaseId,
    { price_compliance: 3, accuracy: 3, availability: 3, service: 3, collection: 3 },
  ];
}
