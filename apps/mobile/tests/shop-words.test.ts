// B31's words and its whitelists (slice 9; docs/plans/stage-2-app-storefront.md): what the page takes
// of the public answers (T9; FQ44), what reads closed today by the server's clock (T1, T4), and the
// lines handoff 3's part 1 draws (F56 to F59).
import openapi from "@monbro/contracts/openapi.json";
import { BRANCH_TIME_ZONE } from "@monbro/domain/format";

import type { Period } from "../src/api/pro.ts";
import { isPublicStorefront, type StorefrontBody, type StorefrontReviewsBody } from "../src/api/shapes.ts";
import { reviewsOf, shopOf } from "../src/api/storefront.ts";
import { tb, tp } from "../src/copy/index.ts";
import { categoryLine, closedTodayOf, newestLine, reviewViewOf, shopViewOf } from "../src/requests/shopWords.ts";

type Examples = Record<string, { value: unknown }>;
const answers = (path: string) =>
  (openapi.paths as unknown as Record<string, { get: { responses: Record<string, unknown> } }>)[path]?.get.responses[
    "200"
  ] as { content: { "application/json": { examples: Examples } } };
const example = (path: string, name: string) => {
  const found = answers(path).content["application/json"].examples[name];
  if (!found) throw new Error(`no example ${name}`);
  return found.value;
};
const PAGE = "/v1/storefronts/{public_id}";
const awa = example(PAGE, "maison_awa") as StorefrontBody;
const priced = example(PAGE, "with_prices") as StorefrontBody;
const [theirPlan] = (example(PAGE, "with_a_plan") as StorefrontBody).campaigns ?? [];
if (!theirPlan) throw new Error("no plan in the example");
const plan = { ...theirPlan, shop: { ...theirPlan.shop, public_id: awa.storefront.public_id } };
const several = example(`${PAGE}/reviews`, "several") as StorefrontReviewsBody;

const at = (iso: string) => Date.parse(iso);
const NOW = at("2026-12-02T08:40:00Z");
const week = (days: Period["day"][], opens = "08:00", closes = "18:00"): Period[] =>
  days.map((day) => ({ day, opens, closes }));
const SIX = week(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]);

test("only the public projection's fields get past shopOf, and never a field the contract doesn't name (T9)", () => {
  const planted = {
    ...awa,
    owner_phone: "+226 00 00 00 27",
    storefront: {
      ...awa.storefront,
      legal_name: "SENTINEL",
      phone_suffix: "27",
      photos: [
        {
          url: "https://photos.example/facade.webp",
          small_url: "https://photos.example/facade-640.webp",
          width: 1200,
          height: 900,
          id: "SENTINEL",
          taken_at: "SENTINEL",
        },
        // The server hasn't made its small copy yet; then one that isn't an address a page may load.
        { url: "https://photos.example/rayon.webp", width: 1200, height: 900 },
        { url: "https://photos.example/caisse.webp", small_url: "http://photos.example/c.webp", width: 9, height: 9 },
        { url: "file:///SENTINEL.jpg", width: 1200, height: 900 },
      ],
    },
    other_branches: awa.other_branches.map((one) => ({ ...one, address: "SENTINEL" })),
    prices: priced.prices?.map((one) => ({ ...one, stock: "SENTINEL", private_answer: 9_000, phone: "27" })),
    price_count: 99,
    campaigns: [{ ...plan, buyers: ["SENTINEL"], shop: { ...plan.shop, phone: "SENTINEL" }, floor_xof: 9_000 }],
  } as unknown as StorefrontBody;
  const shop = shopOf(planted);
  expect(Object.keys(shop).sort()).toEqual(["front", "others", "photos", "plans", "prices", "serverTime"]);
  // Its public photos (`StorefrontPhoto`, B31): their addresses alone, the small copy for the page when there's one
  // (T52), and none this version can't draw.
  expect(shop.photos).toEqual([
    { small: "https://photos.example/facade-640.webp", large: "https://photos.example/facade.webp" },
    { small: "https://photos.example/rayon.webp", large: "https://photos.example/rayon.webp" },
    { small: "https://photos.example/caisse.webp", large: "https://photos.example/caisse.webp" },
  ]);
  // Its prices of the day (Stage 3, slice 4b): the pack, the amount, when it was confirmed and its end.
  expect(shop.prices).toHaveLength(2);
  for (const one of shop.prices)
    expect(Object.keys(one).sort()).toEqual(["amount", "confirmedAt", "entry", "expiresAt", "id"]);
  // Its Plans d'offre (Stage 6, slice 11): what B15's line reads of them.
  expect(shop.plans).toHaveLength(1);
  expect(shop.plans[0]?.shop).toEqual({
    publicId: plan.shop.public_id,
    name: plan.shop.name,
    zone: plan.shop.zone.name,
    zoneId: plan.shop.zone.id,
  });
  expect(Object.keys(shop.front).sort()).toEqual(
    [
      "address",
      "business_name",
      "category_ids",
      "hours",
      "landmark",
      "locality",
      "name",
      "public_id",
      "standing",
      "zone",
    ].sort(),
  );
  expect(shop.others.map((one) => Object.keys(one).sort())).toEqual([["name", "publicId", "standing", "zone"]]);
  expect(JSON.stringify(shop)).not.toMatch(/sentinel|226|phone|private/i);
  // A server that gives none yet leaves the page as it is.
  expect(shopOf(awa)).toMatchObject({ prices: [], plans: [] });
  // Another shop's plan isn't its own, and one this version can't read doesn't take the page away.
  const others = [
    { ...plan, shop: { ...plan.shop, public_id: "bq_autre" } },
    { ...plan, id: "cmp_new", state: "postponed" },
  ];
  const page = { ...planted, campaigns: [plan, ...others] } as unknown as StorefrontBody;
  expect(isPublicStorefront(page)).toBe(true);
  expect(shopOf(page).plans.map(({ id }) => id)).toEqual([plan.id]);
  // « Simulation » is the plans' shown, not one's that has closed.
  const [simulated] = shop.plans;
  if (!simulated) throw new Error("no plan");
  const real = { ...simulated, id: "cmp_real", simulated: false, closesAt: "2027-01-01T18:00:00.000Z" };
  const after = Date.parse(simulated.closesAt) + 1_000;
  expect(shopViewOf({ ...shop, plans: [simulated, real] }, after)).toMatchObject({ simulated: false });
});

test("a review keeps its ratings, text, month and response: never its buyer, a day or a price (FQ44)", () => {
  const [first] = several.items;
  if (!first) throw new Error("no review");
  const planted = {
    ...several,
    items: [{ ...first, buyer: "Ben", purchase_id: "pur_sentinel", created_at: "2026-12-03T10:00:00Z", amount_xof: 1 }],
  } as unknown as StorefrontReviewsBody;
  const { items, more } = reviewsOf(planted);
  expect(more).toBe(true);
  expect(items).toHaveLength(1);
  expect(Object.keys(items[0] ?? {}).sort()).toEqual(["id", "month", "ratings", "response", "text"]);
  expect(JSON.stringify(items)).not.toMatch(/Ben|sentinel|2026-12-03|amount/);
  const [review] = items;
  if (!review) throw new Error("no review");
  expect(reviewViewOf(review)).toEqual({
    id: first.id,
    month: "Décembre 2026",
    rows: [
      { label: "Respect du prix", value: "5 / 5" },
      { label: "Conformité du produit", value: "5 / 5" },
      { label: "Disponibilité", value: "4 / 5" },
      { label: "Service", value: "5 / 5" },
      { label: "Retrait", value: "4 / 5" },
    ],
    text: first.text,
    response: "Merci pour votre achat et à bientôt.",
  });
});

test("closed today: the next opening and today's date, by the server's clock in branch time (F58; T1, T4)", () => {
  // The words below count days in UTC: the one zone branches are in, without daylight saving time.
  expect(BRANCH_TIME_ZONE).toBe("Africa/Ouagadougou");
  const sunday = closedTodayOf(SIX, at("2026-12-06T14:00:00Z"));
  expect(sunday?.next.text).toBe("Prochaine ouverture le 7\u00A0décembre à 8\u00A0h.");
  expect(sunday?.next.spoken).toBe("Prochaine ouverture le lundi 7\u00A0décembre\u00A02026 à 8\u00A0h.");
  expect(sunday?.today).toBe("Dimanche 6\u00A0décembre");
  // From midnight to midnight, and no other day.
  expect(closedTodayOf(SIX, at("2026-12-05T23:59:59Z"))).toBeNull();
  expect(closedTodayOf(SIX, at("2026-12-06T00:00:00Z"))).not.toBeNull();
  expect(closedTodayOf(SIX, at("2026-12-06T23:59:59Z"))).not.toBeNull();
  expect(closedTodayOf(SIX, at("2026-12-07T00:00:00Z"))).toBeNull();
  // The next day it opens, whatever is between, at the first of its two periods, and over a year's end.
  const friday = [...week(["friday"], "15:00", "19:00"), ...week(["friday"], "08:30", "12:30")];
  expect(closedTodayOf(friday, at("2026-12-05T09:00:00Z"))?.next.text).toBe(
    "Prochaine ouverture le 11\u00A0décembre à 08:30.",
  );
  expect(closedTodayOf(friday, at("2026-12-31T09:00:00Z"))?.next.text).toBe(
    "Prochaine ouverture le 1er\u00A0janvier\u00A02027 à 08:30.",
  );
  // Open later today is not closed today; no hours at all say nothing.
  expect(closedTodayOf(friday, at("2026-12-11T20:00:00Z"))).toBeNull();
  expect(closedTodayOf([], NOW)).toBeNull();
});

test("the page's view: the place, the landmark or its absence, the week, and the other branches (F56, F57, F59)", () => {
  const view = shopViewOf(shopOf(awa), NOW);
  expect(view).toMatchObject({
    name: "Maison Awa",
    place: "Gounghin · Ouagadougou",
    address: "Adresse fictive, Gounghin",
    landmark: "Repère · Repère fictif",
    closed: null,
    others: [{ publicId: "bq_5Tn4Vd2Ye8", name: "Boutique Awa", zone: "Pissy", closed: true }],
  });
  expect(view.hours.at(-1)).toBe("Dimanche · fermé");
  const front = { ...awa.storefront };
  delete front.landmark;
  const bare = shopOf({ ...awa, storefront: { ...front, address: "", hours: [] } });
  expect(shopViewOf(bare, NOW)).toMatchObject({
    // Its zone stands under its name already; nothing is said of what the shop hasn't given.
    address: null,
    landmark: null,
    hours: [],
    closed: null,
  });
  // A shop that welcomes no buyer for now never also says it opens on Monday.
  const closed = shopOf({ ...awa, storefront: { ...awa.storefront, standing: "closed", hours: SIX } });
  expect(shopViewOf(closed, at("2026-12-06T14:00:00Z")).closed).toBeNull();
});

test("the categories by the catalog's names, one it doesn't name left out; how many of the newest reviews are shown", () => {
  const names = new Map([
    ["cat_a", "Électronique"],
    ["cat_b", "Maison"],
  ]);
  expect(categoryLine(["cat_a", "cat_gone", "cat_b"], names)).toBe("Électronique · Maison");
  expect(categoryLine(["cat_gone"], names)).toBe("");
  const reviews = reviewsOf(several);
  const [one] = reviews.items;
  if (!one) throw new Error("no review");
  expect(newestLine({ items: [one, one], more: true })).toBe("Les 2 avis les plus récents sont affichés.");
  expect(newestLine({ items: [one], more: true })).toBe("L’avis le plus récent est affiché.");
  expect(newestLine({ items: [one, one], more: false })).toBeNull();
});

test("what a shop's preview promises is what its page says: the same words for each standing (M20, B31; FQ42)", () => {
  for (const standing of ["verified", "restricted", "closed"] as const) {
    expect(tb(`shop.standing.${standing}.title`)).toBe(tp(`storefront.standing.${standing}.title`));
    expect(tb(`shop.standing.${standing}.line`)).toBe(tp(`storefront.standing.${standing}.line`));
  }
});
